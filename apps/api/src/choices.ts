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
  mascots,
  roundMascots,
  rounds,
  userBalances,
} from "@toys/store";
import { and, eq, sql } from "drizzle-orm";
import Redis from "ioredis";
import { env } from "./env.js";

export type MakeChoiceInput = {
  roundId: number;
  mascotId: number;
  amount: number;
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
 *  2. транзакция: debit + INSERT choice + инкремент тоталов маскота;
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
          `поддержка от ${config.minChoice} до ${config.maxChoice} звёзд`,
        );
      }
      const rmRows = await tx
        .select()
        .from(roundMascots)
        .where(and(eq(roundMascots.roundId, round.id), eq(roundMascots.mascotId, input.mascotId)))
        .for("update")
        .limit(1);
      const rm = rmRows[0];
      if (!rm) {
        throw new ChoiceRejected(400, "bad_mascot", "маскот не участвует в раунде");
      }

      // Правило «один маскот на раунд»: ставки на других маскотов блокируются,
      // докидывание выбранному — разрешено (usersCount ниже учтёт топ-ап).
      const myChosen = await tx
        .select({ mascotId: choices.mascotId })
        .from(choices)
        .where(and(eq(choices.roundId, round.id), eq(choices.customerId, customerId)));
      const otherMascot = myChosen.find((c) => Number(c.mascotId) !== input.mascotId);
      if (otherMascot) {
        const lockedTitle = (
          await tx
            .select({ title: mascots.title })
            .from(mascots)
            .where(eq(mascots.id, otherMascot.mascotId))
            .limit(1)
        )[0]?.title;
        throw new ChoiceRejected(
          409,
          "choice_mascot_locked",
          `За раунд можно поддержать только одного маскота — ты выбрал «${lockedTitle ?? "другого"}»`,
        );
      }

      await debit(tx, customerId, input.amount, "Choice", {
        sourceType: "choice",
        sourceId: { roundId: round.id, mascotId: input.mascotId, key: input.idempotencyKey },
      });

      const alreadyChosenThisMascot = await tx
        .select({ id: choices.id })
        .from(choices)
        .where(
          and(
            eq(choices.roundId, round.id),
            eq(choices.mascotId, input.mascotId),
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
          mascotId: input.mascotId,
          amount: BigInt(input.amount),
          idempotencyKey: input.idempotencyKey,
        })
        .returning({ id: choices.id });

      await tx
        .update(roundMascots)
        .set({
          totalChoice: rm.totalChoice + BigInt(input.amount),
          usersCount: rm.usersCount + (alreadyChosenThisMascot.length === 0 ? 1 : 0),
        })
        .where(eq(roundMascots.id, rm.id));

      return inserted[0]?.id as number;
    });

    await maybeReferralBonus(db, customerId);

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

/** Награда пригласившему за первый выбор приглашённого (один раз, флаг referral). */
async function maybeReferralBonus(db: Db, customerId: string): Promise<void> {
  const customerRow = (
    await db
      .select({ referredBy: customers.referredBy })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1)
  )[0];
  if (!customerRow?.referredBy) {
    return;
  }
  const flag = (
    await db.select().from(featureFlags).where(eq(featureFlags.code, "referral")).limit(1)
  )[0];
  if (!flag?.isEnabled) {
    return;
  }
  const bonus = (flag.payload as { bonus?: number } | undefined)?.bonus ?? 200;
  const alreadyRewarded = await db
    .select({ id: ledgerEntries.id })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.sourceType, "referral_bonus"),
        eq(ledgerEntries.customerId, customerRow.referredBy),
        sql`(${ledgerEntries.sourceId} ->> 'referred') = ${customerId}`,
      ),
    )
    .limit(1);
  if (alreadyRewarded.length > 0) {
    return;
  }
  await inTransaction(db, async (tx) => {
    await credit(tx, customerRow.referredBy as string, bonus, "Bonus", {
      sourceType: "referral_bonus",
      sourceId: { referred: customerId },
    });
  });
  await publishBalanceEvent(
    customerRow.referredBy,
    Number(await getBalance(db, customerRow.referredBy)),
  );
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
