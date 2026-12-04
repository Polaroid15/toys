import { canAcceptBet } from "@toys/game-core";
import { REDIS_EVENTS_CHANNEL, RoundConfigSchema } from "@toys/shared";
import type { Db } from "@toys/store";
import {
  bets,
  debit,
  games,
  getBalance,
  InsufficientFundsError,
  inTransaction,
  roundMascots,
  rounds,
  userBalances,
} from "@toys/store";
import { and, eq } from "drizzle-orm";
import Redis from "ioredis";
import { env } from "./env.js";

export type PlaceBetInput = {
  roundId: number;
  mascotId: number;
  amount: number;
  idempotencyKey: string;
};

export type PlaceBetResult =
  | { ok: true; value: { betId: number; balance: number; duplicate: boolean } }
  | { ok: false; status: number; code: string; message: string };

/** Бизнес-отказ ставки: транзакция откатывается броском. */
class BetRejected extends Error {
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

/** Публикация события для сокет-уровня (баланс меняется и из bets, и из воркера). */
export async function publishBalanceEvent(customerId: string, balance: number): Promise<void> {
  await redisPublisher().publish(
    REDIS_EVENTS_CHANNEL,
    JSON.stringify({ type: "balance", customerId, balance }),
  );
}

/**
 * Денежный путь ставки (docs/02, правила денег):
 *  1. идемпотентность по idempotency_key (повтор → 200 с существующей ставкой);
 *  2. транзакция: debit + INSERT bet + инкремент тоталов маскота;
 *  3. ставка только в окне `betting` и в лимитах конфига.
 */
export async function placeBet(
  db: Db,
  slug: string,
  customerId: string,
  input: PlaceBetInput,
): Promise<PlaceBetResult> {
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
    .select({ id: bets.id })
    .from(bets)
    .where(eq(bets.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing[0]) {
    const balance = await getBalance(db, customerId);
    return {
      ok: true,
      value: { betId: existing[0].id, balance: Number(balance), duplicate: true },
    };
  }

  try {
    const betId = await inTransaction(db, async (tx) => {
      const roundRows = await tx
        .select()
        .from(rounds)
        .where(and(eq(rounds.id, input.roundId), eq(rounds.gameId, game.id)))
        .for("update")
        .limit(1);
      const round = roundRows[0];
      if (!round) {
        throw new BetRejected(404, "round_not_found", "round not found");
      }
      const config = RoundConfigSchema.parse(round.config);
      if (
        !canAcceptBet({
          state: round.state as "betting" | "running" | "finished",
          choiceEndTime: round.choiceEndTime.getTime(),
          now: Date.now(),
        })
      ) {
        throw new BetRejected(409, "betting_closed", "ставки не принимаются");
      }
      if (input.amount < config.minBet || input.amount > config.maxBet) {
        throw new BetRejected(400, "bet_out_of_range", `ставка ${config.minBet}–${config.maxBet}`);
      }
      const rmRows = await tx
        .select()
        .from(roundMascots)
        .where(and(eq(roundMascots.roundId, round.id), eq(roundMascots.mascotId, input.mascotId)))
        .for("update")
        .limit(1);
      const rm = rmRows[0];
      if (!rm) {
        throw new BetRejected(400, "bad_mascot", "маскот не участвует в раунде");
      }

      await debit(tx, customerId, input.amount, "Bet", {
        sourceType: "bet",
        sourceId: { roundId: round.id, mascotId: input.mascotId, key: input.idempotencyKey },
      });

      const alreadyBetThisMascot = await tx
        .select({ id: bets.id })
        .from(bets)
        .where(
          and(
            eq(bets.roundId, round.id),
            eq(bets.mascotId, input.mascotId),
            eq(bets.customerId, customerId),
          ),
        )
        .limit(1);

      const inserted = await tx
        .insert(bets)
        .values({
          customerId,
          gameId: game.id,
          roundId: round.id,
          mascotId: input.mascotId,
          amount: BigInt(input.amount),
          idempotencyKey: input.idempotencyKey,
        })
        .returning({ id: bets.id });

      await tx
        .update(roundMascots)
        .set({
          totalBet: rm.totalBet + BigInt(input.amount),
          usersCount: rm.usersCount + (alreadyBetThisMascot.length === 0 ? 1 : 0),
        })
        .where(eq(roundMascots.id, rm.id));

      return inserted[0]?.id as number;
    });

    const bal = await getBalance(db, customerId);
    await publishBalanceEvent(customerId, Number(bal));
    return { ok: true, value: { betId, balance: Number(bal), duplicate: false } };
  } catch (err) {
    if (err instanceof BetRejected) {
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

/** Баланс по customerId (для сокет-уровня). */
export async function balanceOf(db: Db, customerId: string): Promise<number> {
  const rows = await db
    .select({ balance: userBalances.balance })
    .from(userBalances)
    .where(eq(userBalances.customerId, customerId))
    .limit(1);
  return Number(rows[0]?.balance ?? 0n);
}
