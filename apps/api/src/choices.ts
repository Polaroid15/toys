import { canAcceptChoice } from "@toys/game-core";
import { REDIS_EVENTS_CHANNEL, RoundConfigSchema } from "@toys/shared";
import type { Db } from "@toys/store";
import {
  choices,
  credit,
  customers,
  debit,
  featureFlags,
  games,
  getBalance,
  InsufficientFundsError,
  inTransaction,
  ledgerEntries,
  rounds,
  roundToys,
  toys,
  userBalances,
} from "@toys/store";
import { and, eq, gte, sql } from "drizzle-orm";
import Redis from "ioredis";
import { env } from "./env.js";
import { withClaimLock } from "./fraudGuard.js";

export type MakeChoiceInput = {
  roundId: number;
  toyId: number;
  amount: number;
  /** страховка: +20% к списанию; проигрыш вернёт 50% ставки */
  insured?: boolean;
  idempotencyKey: string;
};

export type MakeChoiceResult =
  | { ok: true; value: { choiceId: number; balance: number; duplicate: boolean } }
  | { ok: false; status: number; code: string; message: string };

/** Бизнес-отказ выбора: транзакция откатывается броском. */
class ChoiceRejected extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

let publisher: Redis | null = null;
function redisPublisher(): Redis {
  if (!publisher) {
    publisher = new Redis(env.REDIS_URL);
  }
  return publisher;
}

/** Публикация события для сокет-уровня (баланс меняется и из choices, и из воркера). */
export async function publishBalanceEvent(customerId: string, balance: number): Promise<void> {
  await redisPublisher().publish(
    REDIS_EVENTS_CHANNEL,
    JSON.stringify({ type: "balance", customerId, balance }),
  );
}

/**
 * Денежный путь выбора (docs/02, правила денег):
 *  1. идемпотентность по idempotency_key (повтор → 200 с существующим выбором);
 *  2. транзакция: debit + INSERT choice + инкремент тоталов игрушки;
 *  3. выбор только в окне выбора (state `choosing`) и в лимитах конфига.
 */
export async function makeChoice(
  db: Db,
  slug: string,
  customerId: string,
  input: MakeChoiceInput,
): Promise<MakeChoiceResult> {
  const gameRows = await db.select().from(games).where(eq(games.slug, slug)).limit(1);
  const game = gameRows[0];
  if (!game?.isActive) {
    return {
      ok: false,
      status: 404,
      code: "game_not_found",
      message: "game not found or inactive",
    };
  }

  const existing = await db
    .select({ id: choices.id })
    .from(choices)
    .where(eq(choices.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing[0]) {
    const balance = await getBalance(db, customerId);
    return {
      ok: true,
      value: { choiceId: existing[0].id, balance: Number(balance), duplicate: true },
    };
  }

  try {
    const choiceId = await inTransaction(db, async (tx) => {
      const roundRows = await tx
        .select()
        .from(rounds)
        .where(and(eq(rounds.id, input.roundId), eq(rounds.gameId, game.id)))
        .for("update")
        .limit(1);
      const round = roundRows[0];
      if (!round) {
        throw new ChoiceRejected(404, "round_not_found", "round not found");
      }
      const config = RoundConfigSchema.parse(round.config);
      if (config.economyVersion === 2 && input.insured)
        throw new ChoiceRejected(409, "protection_disabled", "Защита недоступна в этой гонке");
      if (
        !canAcceptChoice({
          state: round.state as "choosing" | "running" | "finished",
          choiceEndTime: round.choiceEndTime.getTime(),
          now: Date.now(),
        })
      ) {
        throw new ChoiceRejected(409, "choices_closed", "окно выбора закрыто");
      }
      if (input.amount < config.minChoice || input.amount > config.maxChoice) {
        throw new ChoiceRejected(
          400,
          "choice_out_of_range",
          `поддержка от ${config.minChoice} до ${config.maxChoice} кэпсов`,
        );
      }
      const rmRows = await tx
        .select()
        .from(roundToys)
        .where(and(eq(roundToys.roundId, round.id), eq(roundToys.toyId, input.toyId)))
        .for("update")
        .limit(1);
      const rm = rmRows[0];
      if (!rm) {
        throw new ChoiceRejected(400, "bad_toy", "игрушка не участвует в раунде");
      }

      // Правило «одна игрушка на раунд»: ставки на других игрушек блокируются,
      // докидывание выбранному — разрешено (usersCount ниже учтёт топ-ап).
      const myChosen = await tx
        .select({ toyId: choices.toyId })
        .from(choices)
        .where(and(eq(choices.roundId, round.id), eq(choices.customerId, customerId)));
      const otherToy = myChosen.find((c) => Number(c.toyId) !== input.toyId);
      if (otherToy) {
        const lockedTitle = (
          await tx
            .select({ title: toys.title })
            .from(toys)
            .where(eq(toys.id, otherToy.toyId))
            .limit(1)
        )[0]?.title;
        throw new ChoiceRejected(
          409,
          "choice_toy_locked",
          `За раунд можно поддержать только одну игрушку — ты выбрал «${lockedTitle ?? "другую"}»`,
        );
      }

      // Страховка: +20% к списанию (ceil); проигрыш вернёт 50% ставки при финализации
      const insurancePremium = input.insured ? Math.ceil(input.amount * 0.2) : 0;
      await debit(tx, customerId, input.amount + insurancePremium, "Choice", {
        sourceType: "choice",
        sourceId: { roundId: round.id, toyId: input.toyId, key: input.idempotencyKey },
      });

      const alreadyChosenThisToy = await tx
        .select({ id: choices.id })
        .from(choices)
        .where(
          and(
            eq(choices.roundId, round.id),
            eq(choices.toyId, input.toyId),
            eq(choices.customerId, customerId),
          ),
        )
        .limit(1);

      const inserted = await tx
        .insert(choices)
        .values({
          customerId,
          gameId: game.id,
          roundId: round.id,
          toyId: input.toyId,
          amount: BigInt(input.amount),
          insured: input.insured === true,
          idempotencyKey: input.idempotencyKey,
        })
        .returning({ id: choices.id });

      await tx
        .update(roundToys)
        .set({
          totalChoice: rm.totalChoice + BigInt(input.amount),
          usersCount: rm.usersCount + (alreadyChosenThisToy.length === 0 ? 1 : 0),
        })
        .where(eq(roundToys.id, rm.id));

      return inserted[0]?.id as number;
    });

    await maybeReferralBonus(db, customerId, input.amount);

    const bal = await getBalance(db, customerId);
    await publishBalanceEvent(customerId, Number(bal));
    return { ok: true, value: { choiceId, balance: Number(bal), duplicate: false } };
  } catch (err) {
    if (err instanceof ChoiceRejected) {
      return { ok: false, status: err.status, code: err.code, message: err.message };
    }
    if (err instanceof InsufficientFundsError) {
      return {
        ok: false,
        status: 402,
        code: "insufficient_funds",
        message: "недостаточно средств",
      };
    }
    throw err;
  }
}

/**
 * Рефералка (двусторонняя, один раз на пару, флаг referral):
 *  - пригласившему +bonus за первый выбор приглашённого;
 *  - приглашённому +inviteeBonus сразу.
 * Антифрод: выбор ≥ minAmount; не более 3 бонусов/сутки пригласившему;
 * отказ, если IP пригласившего и приглашённого совпали за 7 дней (мульт-ферма).
 */
async function maybeReferralBonus(db: Db, customerId: string, choiceAmount: number): Promise<void> {
  const inviteeRow = (
    await db
      .select({ referredBy: customers.referredBy, lastIp: customers.lastIp })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1)
  )[0];
  if (!inviteeRow?.referredBy) {
    return;
  }
  const flag = (
    await db.select().from(featureFlags).where(eq(featureFlags.code, "referral")).limit(1)
  )[0];
  if (!flag?.isEnabled) {
    return;
  }
  const payload =
    (flag.payload as { bonus?: number; inviteeBonus?: number; minAmount?: number } | undefined) ??
    {};
  const minAmount = payload.minAmount ?? 10;
  if (choiceAmount < minAmount) {
    return;
  }
  const referrerId = inviteeRow.referredBy as string;

  const referrerRow = (
    await db
      .select({ lastIp: customers.lastIp })
      .from(customers)
      .where(eq(customers.id, referrerId))
      .limit(1)
  )[0];
  // антифрод: мульт-ферма — совпал IP за 7 дней
  if (inviteeRow.lastIp && referrerRow?.lastIp && inviteeRow.lastIp === referrerRow.lastIp) {
    return;
  }
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const referrerBonusesToday = await db
    .select({ used: sql<number>`count(*)::int` })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.sourceType, "referral_bonus"),
        eq(ledgerEntries.customerId, referrerId),
        gte(ledgerEntries.createdAt, weekAgo),
      ),
    );
  if ((referrerBonusesToday[0]?.used ?? 0) >= 3) {
    return;
  }

  const alreadyRewarded = await db
    .select({ id: ledgerEntries.id })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.sourceType, "referral_bonus"),
        eq(ledgerEntries.customerId, referrerId),
        sql`(${ledgerEntries.sourceId} ->> 'referred') = ${customerId}`,
      ),
    )
    .limit(1);
  if (alreadyRewarded.length > 0) {
    return;
  }

  const bonus = payload.bonus ?? 5;
  const inviteeBonus = payload.inviteeBonus ?? 5;
  // Конкурентность: два одновременных первых выбора — начисление под advisory-локом пары
  await withClaimLock(db, `${referrerId}:${customerId}:referral`, async (tx) => {
    const alreadyRewarded = await tx
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.sourceType, "referral_bonus"),
          eq(ledgerEntries.customerId, referrerId),
          sql`(${ledgerEntries.sourceId} ->> 'referred') = ${customerId}`,
        ),
      )
      .limit(1);
    if (alreadyRewarded.length > 0) {
      return;
    }
    await credit(tx, referrerId, bonus, "Bonus", {
      sourceType: "referral_bonus",
      sourceId: { referred: customerId },
    });
    await credit(tx, customerId, inviteeBonus, "Bonus", {
      sourceType: "referral_invitee",
      sourceId: { referrer: referrerId },
    });
  });
  await publishBalanceEvent(referrerId, Number(await getBalance(db, referrerId)));
  await publishBalanceEvent(customerId, Number(await getBalance(db, customerId)));
}

/** Баланс по customerId (для сокет-уровня). */
export async function balanceOf(db: Db, customerId: string): Promise<number> {
  const rows = await db
    .select({ balance: userBalances.balance })
    .from(userBalances)
    .where(eq(userBalances.customerId, customerId))
    .limit(1);
  return Number(rows[0]?.balance ?? 0n);
}
