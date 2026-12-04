import { Context } from "@temporalio/activity";
import {
  applyPointsDelta,
  computeAwards,
  mergeTheme,
  pickWinner,
  pointsForRound,
} from "@toys/game-core";
import {
  DEFAULT_ROUND_CONFIG,
  DEFAULT_THEME,
  REDIS_EVENTS_CHANNEL,
  type RoundConfig,
  RoundConfigSchema,
} from "@toys/shared";
import {
  buildRoundDto,
  choices,
  createDb,
  credit,
  type Db,
  games,
  getBalance,
  inTransaction,
  mascots,
  pointsEntries,
  roundMascots,
  rounds,
  seasonalEvents,
  forceFinishRound as storeForceFinish,
} from "@toys/store";
import { and, asc, eq } from "drizzle-orm";
import Redis from "ioredis";

export interface RoundActivitiesDeps {
  dbUrl: string;
  redisUrl: string;
}

/**
 * Activities — единственное место с I/O и случайностью (docs/02, детерминизм):
 * workflow-код только читает их результаты.
 */
export function makeRoundActivities(deps: RoundActivitiesDeps) {
  const { db }: { db: Db } = createDb(deps.dbUrl);
  const redis = new Redis(deps.redisUrl);

  async function publish(event: unknown): Promise<void> {
    await redis.publish(REDIS_EVENTS_CHANNEL, JSON.stringify(event));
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

    const board = await db
      .select({ id: mascots.id })
      .from(mascots)
      .where(and(eq(mascots.gameId, gameId), eq(mascots.isAvailable, true)))
      .orderBy(asc(mascots.id))
      .limit(8);
    if (board.length < 2) {
      throw new Error(`game ${gameId} needs ≥2 available mascots, has ${board.length}`);
    }

    const created = await db
      .insert(rounds)
      .values({
        gameId,
        state: "choosing",
        choiceEndTime: new Date(Date.now() + config.choiceWindowSec * 1000),
        iterationsCount: config.iterationsCount,
        config,
        workflowId: Context.current().info.workflowExecution?.workflowId ?? "unknown",
      })
      .returning({ id: rounds.id });
    const roundId = created[0]?.id ?? 0;

    await db
      .insert(roundMascots)
      .values(board.map((m, i) => ({ roundId, mascotId: m.id, orderNumber: i + 1 })));

    log.info(`round ${roundId} started for ${game.slug}`);
    await publish({ type: "board", gameId, round: await roundDto(roundId) });

    return { roundId, choiceWindowMs: config.choiceWindowSec * 1000, config };
  }

  async function roundIteration(roundId: number, iterationIndex: number): Promise<void> {
    const rmRows = await db
      .select({ id: roundMascots.id, mascotId: roundMascots.mascotId, points: roundMascots.points })
      .from(roundMascots)
      .where(eq(roundMascots.roundId, roundId));
    const config = await roundConfigOf(roundId);

    const deltas = rmRows.map((rm) => {
      let delta = randInt(0, config.maxStepPerIteration);
      if (Math.random() < 0.15) {
        delta += randInt(0, config.maxStepPerIteration);
      }
      return { mascotId: rm.mascotId, delta };
    });

    const next = applyPointsDelta(
      rmRows.map((rm) => ({ mascotId: rm.mascotId, points: rm.points, orderNumber: 0 })),
      deltas,
    );
    for (let i = 0; i < next.length; i++) {
      const rmId = rmRows[i]?.id;
      const m = next[i];
      if (rmId !== undefined && m !== undefined) {
        await db.update(roundMascots).set({ points: m.points }).where(eq(roundMascots.id, rmId));
      }
    }
    await db
      .update(rounds)
      .set({ currentIteration: iterationIndex + 1 })
      .where(eq(rounds.id, roundId));

    const dto = await roundDto(roundId);
    await publish({ type: "board", gameId: dto.gameId, round: dto });
  }

  async function roundFinalize(roundId: number): Promise<{ winnerMascotId: number | null }> {
    const log = Context.current().log;
    const roundRows = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
    const round = roundRows[0];
    if (!round) {
      throw new Error(`round ${roundId} not found`);
    }
    const config = RoundConfigSchema.parse(round.config);
    const gameId = round.gameId;

    const rmRows = await db
      .select({
        rmId: roundMascots.id,
        mascotId: roundMascots.mascotId,
        points: roundMascots.points,
        orderNumber: roundMascots.orderNumber,
      })
      .from(roundMascots)
      .where(eq(roundMascots.roundId, roundId));

    const winnerMascotId = pickWinner(
      rmRows.map((r) => ({ mascotId: r.mascotId, points: r.points, orderNumber: r.orderNumber })),
    );

    const choiceRows = await db
      .select({
        id: choices.id,
        customerId: choices.customerId,
        mascotId: choices.mascotId,
        amount: choices.amount,
      })
      .from(choices)
      .where(eq(choices.roundId, roundId));
    const choiceInputs = choiceRows.map((c) => ({
      choiceId: c.id,
      customerId: c.customerId,
      mascotId: Number(c.mascotId),
      amount: Number(c.amount),
    }));

    const { awards, fund } = computeAwards(choiceInputs, winnerMascotId ?? -1, config.rtpBps);

    await inTransaction(db, async (tx) => {
      for (const rm of rmRows) {
        await tx
          .update(roundMascots)
          .set({ isWin: rm.mascotId === winnerMascotId })
          .where(eq(roundMascots.id, rm.rmId));
      }
      for (const a of awards) {
        await tx
          .update(choices)
          .set({ awardAmount: BigInt(a.award), isWin: a.isWin })
          .where(eq(choices.id, a.choiceId));

        if (a.award > 0) {
          await credit(tx, a.customerId, a.award, a.isRefund ? "Refund" : "Award", {
            sourceType: "round",
            sourceId: { roundId, choiceId: a.choiceId },
          });
        }

        // Очки: участие (был выбор) — отдельной записью, победа — отдельно.
        const award = a.isRefund ? 0 : a.award;
        const participationPts = pointsForRound(config.pointsRule, {
          hadChoice: true,
          awardAmount: 0,
        });
        const winPts = pointsForRound(config.pointsRule, { hadChoice: false, awardAmount: award });
        if (participationPts > 0) {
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
      await tx
        .update(rounds)
        .set({ state: "finished", finishedAt: new Date() })
        .where(eq(rounds.id, roundId));
    });

    for (const customerId of new Set(awards.map((a) => a.customerId))) {
      const bal = await getBalance(db, customerId);
      await publish({ type: "balance", customerId, balance: Number(bal) });
    }

    const dto = await roundDto(roundId);
    await publish({ type: "round-ended", gameId, round: dto, winnerMascotId });
    log.info(`round ${roundId} finished: winner=${winnerMascotId}, fund=${fund}`);
    return { winnerMascotId };
  }

  async function roundConfigOf(roundId: number): Promise<RoundConfig> {
    const rows = await db
      .select({ config: rounds.config })
      .from(rounds)
      .where(eq(rounds.id, roundId))
      .limit(1);
    return RoundConfigSchema.parse(rows[0]?.config);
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

  return {
    roundInit,
    roundIteration,
    roundFinalize,
    seasonalDelays,
    activateEvent,
    deactivateEvent,
    forceFinishRound,
  };
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}
