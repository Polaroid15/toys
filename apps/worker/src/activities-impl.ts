import { Context } from "@temporalio/activity";
import {
  applyPointsDelta,
  computeAwards,
  computeAwardsPodium,
  mergeTheme,
  nextFeeBps,
  pickWinners,
  pointsForRound,
  settleAlpha,
} from "@toys/game-core";
import {
  DEFAULT_ROUND_CONFIG,
  DEFAULT_THEME,
  drawRace,
  REDIS_EVENTS_CHANNEL,
  type RoundConfig,
  RoundConfigSchema,
} from "@toys/shared";
import {
  botSettings,
  buildRoundDto,
  choices,
  createDb,
  credit,
  customers,
  type Db,
  featureFlags,
  games,
  getBalance,
  inTransaction,
  ledgerEntries,
  metricDaily,
  payments,
  pointsEntries,
  rounds,
  roundToys,
  seasonalEvents,
  forceFinishRound as storeForceFinish,
  toys,
} from "@toys/store";
import { and, asc, desc, eq, gte, inArray, like, lt, sql } from "drizzle-orm";
import Redis from "ioredis";

export interface RoundActivitiesDeps {
  dbUrl: string;
  redisUrl: string;
}

/** Системный аккаунт платформы: туда уходит доля фонда (10000 − rtpBps). См. seed.sql. */
const PLATFORM_CUSTOMER_ID =
  process.env.PLATFORM_CUSTOMER_ID ?? "00000000-0000-0000-0000-000000000001";

/**
 * Activities — единственное место с I/O и случайностью (docs/02, детерминизм):
 * workflow-код только читает их результаты.
 */
export function makeRoundActivities(deps: RoundActivitiesDeps) {
  const { db } = createDb(deps.dbUrl);
  const redis = new Redis(deps.redisUrl);
  return roundActivities(db, async (event) => {
    await redis.publish(REDIS_EVENTS_CHANNEL, JSON.stringify(event));
  });
}

export function roundActivities(db: Db, publish: (event: unknown) => Promise<void>) {
  let cachedDay: { day: string; fee: number } | undefined;
  async function dailyFee() {
    const day = new Date().toISOString().slice(0, 10);
    if (cachedDay?.day === day) return cachedDay.fee;
    const latest = (
      await db.execute<{ day: string; fee: number }>(
        sql`SELECT day::text,fee_bps AS fee FROM alpha_day ORDER BY day DESC LIMIT 1`,
      )
    ).rows[0];
    if (latest?.day === day) {
      cachedDay = latest;
      return latest.fee;
    }
    const history = await db.execute<{
      volume: number;
      net: number;
      eligible: number;
      fees: number;
    }>(sql`
      SELECT volume::float8,net::float8,eligible::float8,fees::float8 FROM alpha_flow ORDER BY day`);
    const fee = nextFeeBps(history.rows, latest?.fee);
    await db.execute(sql`DELETE FROM analytics_daily WHERE day<${day}::date-30`);
    await db.execute(sql`INSERT INTO alpha_day VALUES(${day},${fee}) ON CONFLICT DO NOTHING`);
    const saved = (
      await db.execute<{ fee: number }>(sql`SELECT fee_bps AS fee FROM alpha_day WHERE day=${day}`)
    ).rows[0];
    if (!saved) throw Error("missing daily rate");
    cachedDay = { day, fee: saved.fee };
    return saved.fee;
  }

  async function gameSlugOf(roundId: number): Promise<string> {
    const rows = await db
      .select({ slug: games.slug })
      .from(rounds)
      .innerJoin(games, eq(games.id, rounds.gameId))
      .where(eq(rounds.id, roundId))
      .limit(1);
    const slug = rows[0]?.slug;
    if (!slug) {
      throw new Error(`round ${roundId}: game not found`);
    }
    return slug;
  }

  async function roundDto(roundId: number) {
    const roundRows = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
    const round = roundRows[0];
    if (!round) {
      throw new Error(`round ${roundId} disappeared`);
    }
    const slug = await gameSlugOf(roundId);
    return buildRoundDto(db, round.gameId, slug, {
      id: round.id,
      state: round.state,
      choiceEndTime: round.choiceEndTime,
      iterationsCount: round.iterationsCount,
      currentIteration: round.currentIteration,
      config: round.config,
    });
  }

  async function roundInit(
    gameId: string,
  ): Promise<{ roundId: number; choiceWindowMs: number; config: RoundConfig }> {
    const log = Context.current().log;
    const gameRows = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
    const game = gameRows[0];
    if (!game) {
      throw new Error(`game ${gameId} not found`);
    }
    const config = RoundConfigSchema.parse({
      ...DEFAULT_ROUND_CONFIG,
      ...(game.config as object | undefined),
    });

    // Ротация: если доступных игрушек больше toysPerRound — случайная выборка
    // на каждый раунд (шанс угадать выше, состав «свежее»).
    const available = await db
      .select({ id: toys.id, cardNumber: toys.cardNumber })
      .from(toys)
      .where(and(eq(toys.gameId, gameId), eq(toys.isAvailable, true)));
    const take = Math.min(config.toysPerRound, available.length);
    const { board, standard } = drawRace(game.slug, available, take, Math.random);
    if (board.length < 2) {
      throw new Error(`game ${gameId} needs ≥2 available toys, has ${available.length}`);
    }

    // Золотой раунд: с шансом goldenChanceBps платформа не берёт долю — весь фонд игрокам
    const golden = Math.random() * 10_000 < config.goldenChanceBps;
    const fee = await dailyFee();
    const snapshotConfig: RoundConfig = {
      ...config,
      collection: standard ? 1 : undefined,
      neuralDeck: undefined,
      economyVersion: 2,
      golden,
      rtpBps: golden ? 10000 : 10000 - fee,
    };

    const created = await db
      .insert(rounds)
      .values({
        gameId,
        state: "choosing",
        choiceEndTime: new Date(Date.now() + snapshotConfig.choiceWindowSec * 1000),
        iterationsCount: snapshotConfig.iterationsCount,
        config: snapshotConfig,
        workflowId: Context.current().info.workflowExecution?.workflowId ?? "unknown",
      })
      .returning({ id: rounds.id });
    const roundId = created[0]?.id ?? 0;

    await db
      .insert(roundToys)
      .values(board.map((m, i) => ({ roundId, toyId: m.id, orderNumber: i + 1 })));

    if (golden) {
      log.info(`round ${roundId} is GOLDEN for ${game.slug} (rtp 100%)`);
    }
    log.info(`round ${roundId} started for ${game.slug}`);
    await publish({ type: "board", gameId, round: await roundDto(roundId) });

    return {
      roundId,
      choiceWindowMs: snapshotConfig.choiceWindowSec * 1000,
      config: snapshotConfig,
    };
  }

  async function roundIteration(roundId: number, iterationIndex: number): Promise<void> {
    const rmRows = await db
      .select({ id: roundToys.id, toyId: roundToys.toyId, points: roundToys.points })
      .from(roundToys)
      .where(eq(roundToys.roundId, roundId));
    const config = await roundConfigOf(roundId);

    const deltas = rmRows.map((rm) => {
      let delta = randInt(0, config.maxStepPerIteration);
      if (Math.random() < 0.15) {
        delta += randInt(0, config.maxStepPerIteration);
      }
      return { toyId: rm.toyId, delta };
    });

    const next = applyPointsDelta(
      rmRows.map((rm) => ({ toyId: rm.toyId, points: rm.points, orderNumber: 0 })),
      deltas,
    );
    for (let i = 0; i < next.length; i++) {
      const rmId = rmRows[i]?.id;
      const m = next[i];
      if (rmId !== undefined && m !== undefined) {
        await db.update(roundToys).set({ points: m.points }).where(eq(roundToys.id, rmId));
      }
    }
    await db
      .update(rounds)
      .set({
        currentIteration: iterationIndex + 1,
        // окно выбора кончилось — гонка пошла (до этого флип был потерян: UI показывал «Выбор открыт 0»)
        ...(iterationIndex === 0 ? { state: "running" as const } : {}),
      })
      .where(and(eq(rounds.id, roundId), inArray(rounds.state, ["choosing", "running"])));

    const dto = await roundDto(roundId);
    await publish({ type: "board", gameId: dto.gameId, round: dto });
  }

  async function roundFinalize(roundId: number): Promise<{ winnerToyId: number | null }> {
    const log = Context.current().log;
    const result = await inTransaction(db, async (tx) => {
      const roundRows = await tx
        .select()
        .from(rounds)
        .where(eq(rounds.id, roundId))
        .for("update")
        .limit(1);
      const round = roundRows[0];
      if (!round) {
        throw new Error(`round ${roundId} not found`);
      }
      if (round.state === "finished") {
        // Повторный вызов (ретрай активности / раунд уже закрыт force-finish):
        // деньги разведены, повторное начисление недопустимо.
        log.warn(`round ${roundId} already finished — skip finalize`);
        return null;
      }
      const config = RoundConfigSchema.parse(round.config);
      const gameId = round.gameId;

      const rmRows = await tx
        .select({
          rmId: roundToys.id,
          toyId: roundToys.toyId,
          points: roundToys.points,
          orderNumber: roundToys.orderNumber,
          totalChoice: roundToys.totalChoice,
        })
        .from(roundToys)
        .where(eq(roundToys.roundId, roundId));

      // Победители: один или тройка лидеров (подиум) — по режиму варианта.
      const winners = pickWinners(
        rmRows.map((r) => ({ toyId: r.toyId, points: r.points, orderNumber: r.orderNumber })),
        config.winnerMode === "podium3" ? 3 : 1,
      );
      const winnerToyId = winners[0] ?? null;

      const choiceRows = await tx
        .select({
          id: choices.id,
          customerId: choices.customerId,
          toyId: choices.toyId,
          amount: choices.amount,
          insured: choices.insured,
          isBot: customers.isBot,
        })
        .from(choices)
        .innerJoin(customers, eq(customers.id, choices.customerId))
        .where(eq(choices.roundId, roundId));
      const choiceInputs = choiceRows.map((c) => ({
        choiceId: c.id,
        customerId: c.customerId,
        toyId: Number(c.toyId),
        amount: Number(c.amount),
      }));
      const botOwners = new Set(choiceRows.filter((c) => c.isBot).map((c) => c.id));

      const { awards, fund, platformShare } =
        config.economyVersion === 2
          ? settleAlpha(
              choiceInputs.filter((c) => !botOwners.has(c.choiceId)),
              winners,
              config.rtpBps,
            )
          : config.winnerMode === "podium3"
            ? computeAwardsPodium(choiceInputs, winners, config.rtpBps)
            : computeAwards(choiceInputs, winnerToyId ?? -1, config.rtpBps);

      for (const rm of rmRows) {
        await tx
          .update(roundToys)
          .set({ isWin: winners.includes(rm.toyId) })
          .where(eq(roundToys.id, rm.rmId));
      }
      const participants = new Set<string>();
      for (const a of awards) {
        await tx
          .update(choices)
          .set({ awardAmount: BigInt(a.award), isWin: a.isWin })
          .where(eq(choices.id, a.choiceId));

        const award = a.isRefund ? 0 : a.award - (a.returnAmount ?? 0);
        const returned = a.award - award;
        if (returned > 0 && !botOwners.has(a.choiceId)) {
          await credit(tx, a.customerId, returned, "Refund", {
            sourceType: "round",
            sourceId: { roundId, choiceId: a.choiceId },
          });
        }
        if (award > 0 && !botOwners.has(a.choiceId)) {
          // Боты не получают призов: award записан для статистики, кошелёк не трогаем.
          await credit(tx, a.customerId, award, "Award", {
            sourceType: "round",
            sourceId: { roundId, choiceId: a.choiceId },
          });
        }

        // Очки: участие — отдельной записью, угаданный исход — отдельно. Ботам очков нет.
        if (botOwners.has(a.choiceId)) {
          continue;
        }

        const participationPts = pointsForRound(config.pointsRule, {
          hadChoice: true,
          awardAmount: 0,
        });
        const winPts = pointsForRound(config.pointsRule, { hadChoice: false, awardAmount: award });
        if (
          participationPts > 0 &&
          (config.economyVersion !== 2 || !participants.has(a.customerId))
        ) {
          participants.add(a.customerId);
          await tx.insert(pointsEntries).values({
            customerId: a.customerId,
            gameId,
            roundId,
            points: participationPts,
            reason: "participation",
          });
        }
        if (winPts > 0) {
          await tx.insert(pointsEntries).values({
            customerId: a.customerId,
            gameId,
            roundId,
            points: winPts,
            reason: "win",
          });
        }
      }
      // Тёмная лошадка ×2: наименее поддержанная игрушка с ненулевым фондом.
      // Угадал её (победа или тройка подиума) → приз удваивается доп-начислением.
      let darkHorsePaid = 0n;
      const fundedToys = rmRows.filter((r) => r.totalChoice > 0n);
      if (config.economyVersion !== 2 && fundedToys.length > 1) {
        const darkHorse = fundedToys.reduce((min, r) =>
          r.totalChoice < min.totalChoice ? r : min,
        );
        if (winners.includes(darkHorse.toyId)) {
          for (const a of awards) {
            const row = choiceInputs.find((ci) => ci.choiceId === a.choiceId);
            if (
              a.isWin &&
              a.award > 0 &&
              !botOwners.has(a.choiceId) &&
              row?.toyId === darkHorse.toyId
            ) {
              const bonus = Math.floor(a.award); // ещё столько же — суммарно ×2
              if (bonus > 0) {
                await credit(tx, a.customerId, bonus, "Bonus", {
                  sourceType: "darkhorse",
                  sourceId: { roundId, toyId: darkHorse.toyId },
                });
                darkHorsePaid += BigInt(bonus);
              }
            }
          }
        }
      }

      // Страховка: проигравшие застрахованные выборы людей — возврат 50% ставки.
      let insurancePaid = 0n;
      const insuredRows = choiceRows.filter((c) => c.insured && !c.isBot);
      for (const c of insuredRows) {
        const award = awards.find((a) => a.choiceId === c.id);
        if (award && !award.isWin && !award.isRefund) {
          const refund = Math.floor(Number(c.amount) / 2);
          if (refund > 0) {
            await credit(tx, c.customerId, refund, "Refund", {
              sourceType: "insurance_payout",
              sourceId: { roundId, choiceId: c.id },
            });
            insurancePaid += BigInt(refund);
          }
        }
      }

      // Доля платформы = платформенный остаток (fund − призы) минус доплаты
      // (тёмная лошадка, страховки). В золотом раунде rtpBps=10000 — остаток нулевой.
      const feeShare = BigInt(platformShare) - darkHorsePaid - insurancePaid;
      if (feeShare > 0n) {
        await credit(tx, PLATFORM_CUSTOMER_ID, Number(feeShare), "Fee", {
          sourceType: "round",
          sourceId: { roundId, gameId, rtpBps: config.rtpBps, golden: config.golden },
        });
      }
      await tx
        .update(rounds)
        .set({ state: "finished", finishedAt: new Date() })
        .where(eq(rounds.id, roundId));
      return { awards, gameId, winnerToyId, fund };
    });
    if (!result) return { winnerToyId: null };
    const { awards, gameId, winnerToyId, fund } = result;
    for (const customerId of new Set(awards.map((a) => a.customerId))) {
      const bal = await getBalance(db, customerId);
      await publish({ type: "balance", customerId, balance: Number(bal) });
    }

    const dto = await roundDto(roundId);
    await publish({ type: "round-ended", gameId, round: dto, winnerToyId });
    log.info(`round ${roundId} finished: winner=${winnerToyId}, fund=${fund}`);
    return { winnerToyId };
  }

  async function roundConfigOf(roundId: number): Promise<RoundConfig> {
    const rows = await db
      .select({ config: rounds.config })
      .from(rounds)
      .where(eq(rounds.id, roundId))
      .limit(1);
    return RoundConfigSchema.parse(rows[0]?.config);
  }

  /** Зачисление Telegram Stars: идемпотентно по charge_id (payments). */
  async function creditPayment(input: {
    customerId: string;
    chargeId: string;
    amount: number;
  }): Promise<{ credited: boolean }> {
    let credited = false;
    let balance = 0;
    await inTransaction(db, async (tx) => {
      const inserted = await tx
        .insert(payments)
        .values({
          customerId: input.customerId,
          chargeId: input.chargeId,
          amount: BigInt(input.amount),
          status: "paid",
        })
        .onConflictDoNothing()
        .returning({ id: payments.id });
      if (!inserted[0]) {
        return; // повторная доставка — уже зачислено
      }
      balance = Number(
        await credit(tx, input.customerId, input.amount, "Purchase", {
          sourceType: "stars",
          sourceId: { chargeId: input.chargeId },
        }),
      );
      credited = true;
    });
    if (credited) {
      await publish({ type: "balance", customerId: input.customerId, balance });
    }
    return { credited };
  }

  /** Метрики за вчера → metric_daily (upsert). Определения — docs/03, 3.9. */
  async function computeDailyMetrics(): Promise<{ day: string }> {
    const end = new Date();
    end.setUTCHours(0, 0, 0, 0);
    const start = new Date(end.getTime() - 86_400_000);
    const day = start.toISOString().slice(0, 10);

    const dauRows = await db
      .select({ n: sql<number>`count(distinct ${ledgerEntries.customerId})::int` })
      .from(ledgerEntries)
      .where(and(gte(ledgerEntries.createdAt, start), lt(ledgerEntries.createdAt, end)));
    const newRows = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(customers)
      .where(and(gte(customers.createdAt, start), lt(customers.createdAt, end)));
    const choiceRows = await db
      .select({
        n: sql<number>`count(*)::int`,
        stars: sql<number>`coalesce(sum(${choices.amount}), 0)::bigint`,
      })
      .from(choices)
      .where(and(gte(choices.createdAt, start), lt(choices.createdAt, end)));
    const outRows = await db
      .select({
        stars: sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)::bigint`,
      })
      .from(ledgerEntries)
      .where(
        and(
          gte(ledgerEntries.createdAt, start),
          lt(ledgerEntries.createdAt, end),
          inArray(ledgerEntries.kind, ["Award", "Refund", "Gift", "Bonus"]),
        ),
      );

    await db
      .insert(metricDaily)
      .values({
        day,
        dau: dauRows[0]?.n ?? 0,
        newPlayers: newRows[0]?.n ?? 0,
        choicesCount: choiceRows[0]?.n ?? 0,
        starsIn: BigInt(choiceRows[0]?.stars ?? 0),
        starsOut: BigInt(outRows[0]?.stars ?? 0),
      })
      .onConflictDoUpdate({
        target: metricDaily.day,
        set: {
          dau: dauRows[0]?.n ?? 0,
          newPlayers: newRows[0]?.n ?? 0,
          choicesCount: choiceRows[0]?.n ?? 0,
          starsIn: BigInt(choiceRows[0]?.stars ?? 0),
          starsOut: BigInt(outRows[0]?.stars ?? 0),
          computedAt: new Date(),
        },
      });
    return { day };
  }

  /** Паузы для SeasonalEventWorkflow; результат кэшируется в истории воркфлоу. */
  async function seasonalDelays(input: {
    startsAtMs: number;
    endsAtMs: number;
  }): Promise<{ msUntilStart: number; msUntilEnd: number }> {
    const now = Date.now();
    return {
      msUntilStart: Math.max(0, input.startsAtMs - now),
      msUntilEnd: Math.max(0, input.endsAtMs - now),
    };
  }

  /** Включение ивента: kill switch в on + рассылка новой темы во все борды. */
  async function activateEvent(code: string): Promise<void> {
    const log = Context.current().log;
    await db.update(seasonalEvents).set({ isEnabled: true }).where(eq(seasonalEvents.code, code));
    const rows = await db
      .select()
      .from(seasonalEvents)
      .where(eq(seasonalEvents.code, code))
      .limit(1);
    const theme = mergeTheme(DEFAULT_THEME, (rows[0]?.theme as object | undefined) ?? null);
    await publish({ type: "theme", gameId: "*", theme });
    log.info(`event ${code} activated`);
  }

  /** Выключение ивента: тема откатывается к дефолтной. */
  async function deactivateEvent(code: string): Promise<void> {
    const log = Context.current().log;
    await db.update(seasonalEvents).set({ isEnabled: false }).where(eq(seasonalEvents.code, code));
    await publish({ type: "theme", gameId: "*", theme: DEFAULT_THEME });
    log.info(`event ${code} deactivated`);
  }

  /** Админский force-finish: логика в @toys/store/forceFinish. */
  async function forceFinishRound(roundId: number): Promise<{ refunded: number }> {
    const log = Context.current().log;
    const res = await storeForceFinish(db, roundId);
    log.info(`round ${roundId} force-finished, refunded ${res.refunded}`);
    return { refunded: res.refunded };
  }

  /**
   * Волна ботов (docs/04, 3.3): добирает выборы ботов до целевого числа
   * `ceil(botsCount * waveIndex / wavesTotal)`. Боты — customers с
   * is_bot=true и синтетическим telegramUserId < 0. Выбор входит в фонд,
   * кошелёк бота не трогается. Выключено настройкой — волна пропускается.
   */
  async function botWave(
    roundId: number,
    waveIndex: number,
    wavesTotal: number,
  ): Promise<{ placed: number }> {
    const roundRows = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
    const round = roundRows[0];
    if (round?.state !== "choosing" || RoundConfigSchema.parse(round.config).economyVersion === 2) {
      return { placed: 0 };
    }
    const settings = (
      await db.select().from(botSettings).where(eq(botSettings.gameId, round.gameId)).limit(1)
    )[0];
    if (!settings?.enabled || settings.botsCount <= 0) {
      return { placed: 0 };
    }

    const rmRows = await db
      .select({
        rmId: roundToys.id,
        toyId: roundToys.toyId,
        totalChoice: roundToys.totalChoice,
        usersCount: roundToys.usersCount,
      })
      .from(roundToys)
      .where(eq(roundToys.roundId, roundId));
    if (rmRows.length === 0) {
      return { placed: 0 };
    }

    const gameBots = await ensureBots(round.gameId, settings.botsCount);
    const alreadyChosen = new Set(
      (
        await db
          .select({ customerId: choices.customerId })
          .from(choices)
          .innerJoin(customers, eq(customers.id, choices.customerId))
          .where(and(eq(choices.roundId, roundId), eq(customers.isBot, true)))
      ).map((r) => r.customerId),
    );

    const target = Math.ceil((settings.botsCount * waveIndex) / wavesTotal);
    const pending = gameBots.filter((b) => !alreadyChosen.has(b.id));
    const toPlace = Math.max(0, target - alreadyChosen.size);
    const batch = pending.slice(0, toPlace);

    let placed = 0;
    for (const bot of batch) {
      const rm = rmRows[Math.floor(Math.random() * rmRows.length)];
      if (!rm) {
        continue;
      }
      const span = Number(settings.amountMax - settings.amountMin) + 1;
      const amount = settings.amountMin + BigInt(Math.floor(Math.random() * span));
      const added = await inTransaction(db, async (tx) => {
        const [current] = await tx
          .select({ state: rounds.state })
          .from(rounds)
          .where(eq(rounds.id, roundId))
          .for("update");
        if (current?.state !== "choosing") return false;
        const [prior] = await tx
          .select({ id: choices.id })
          .from(choices)
          .where(and(eq(choices.roundId, roundId), eq(choices.customerId, bot.id)))
          .limit(1);
        if (prior) return false;
        await tx.insert(choices).values({
          customerId: bot.id,
          gameId: round.gameId,
          roundId,
          toyId: rm.toyId,
          amount,
          idempotencyKey: crypto.randomUUID(),
        });
        await tx
          .update(roundToys)
          .set({
            totalChoice: sql`${roundToys.totalChoice} + ${amount}`,
            usersCount: sql`${roundToys.usersCount} + 1`,
          })
          .where(eq(roundToys.id, rm.rmId));
        return true;
      });
      if (added) placed++;
    }
    if (placed > 0) {
      const dto = await roundDto(roundId);
      await publish({ type: "board", gameId: dto.gameId, round: dto });
    }
    return { placed };
  }

  /** Пул ботов варианта: username = `Bot·<slug>·<n>`, telegramUserId < 0. */
  async function ensureBots(gameId: string, count: number): Promise<{ id: string }[]> {
    const existing = await db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.isBot, true), like(customers.username, `Bot\u00b7${gameId}\u00b7%`)))
      .orderBy(asc(customers.id))
      .limit(count);
    const created: { id: string }[] = [...existing];
    for (let i = existing.length + 1; i <= count; i++) {
      const telegramUserId = -BigInt(hashCode(`bot:${gameId}:${i}`));
      const inserted = await db
        .insert(customers)
        .values({ telegramUserId, username: `Bot\u00b7${gameId}\u00b7${i}`, isBot: true })
        .onConflictDoNothing()
        .returning({ id: customers.id });
      if (inserted[0]) {
        created.push(inserted[0]);
      } else {
        const again = await db
          .select({ id: customers.id })
          .from(customers)
          .where(eq(customers.telegramUserId, telegramUserId))
          .limit(1);
        if (again[0]) {
          created.push(again[0]);
        }
      }
    }
    return created;
  }

  function hashCode(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) {
      h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h) + 1;
  }

  /** Раздача призов топ-3 за вчера (flag leaderboard_prizes). Боты исключены. */
  async function awardDailyPrizes(): Promise<{ paid: number }> {
    const log = Context.current().log;
    const flagRows = await db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.code, "leaderboard_prizes"))
      .limit(1);
    const flag = flagRows[0];
    if (!flag?.isEnabled) {
      log.info("leaderboard prizes disabled");
      return { paid: 0 };
    }
    const prizes = ((flag.payload as { prizes?: number[] } | undefined)?.prizes ?? []).slice(0, 3);
    if (prizes.length === 0) {
      return { paid: 0 };
    }
    const dayStart = new Date(Date.now() - 86_400_000);
    dayStart.setUTCHours(0, 0, 0, 0);

    const top = await db
      .select({
        customerId: pointsEntries.customerId,
        total: sql<number>`sum(${pointsEntries.points})::int`,
      })
      .from(pointsEntries)
      .innerJoin(customers, eq(customers.id, pointsEntries.customerId))
      .where(and(eq(customers.isBot, false), gte(pointsEntries.createdAt, dayStart)))
      .groupBy(pointsEntries.customerId)
      .orderBy(desc(sql`sum(${pointsEntries.points})`))
      .limit(prizes.length);

    let paid = 0;
    for (let i = 0; i < top.length; i++) {
      const entry = top[i];
      const amount = prizes[i];
      if (!entry || !amount || amount <= 0) {
        continue;
      }
      await inTransaction(db, async (tx) => {
        await credit(tx, entry.customerId, amount, "Award", {
          sourceType: "leaderboard_daily",
          sourceId: { place: i + 1, points: entry.total },
        });
      });
      paid++;
      log.info(`leaderboard prize ${i + 1} place: +${amount}`);
    }
    return { paid };
  }

  return {
    roundInit,
    roundIteration,
    roundFinalize,
    botWave,
    creditPayment,
    computeDailyMetrics,
    awardDailyPrizes,
    seasonalDelays,
    activateEvent,
    deactivateEvent,
    forceFinishRound,
  };
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}
