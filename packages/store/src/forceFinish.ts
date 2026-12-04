import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "./client.js";
import { bets, rounds } from "./schema.js";
import { credit, inTransaction } from "./wallet.js";

export type ForceFinishResult = { refunded: number; wasFinished: boolean };

/**
 * Админский force-finish (docs/03, ранбук): откат незавершённых ставок
 * и закрытие раунда. Вызывается после отмены воркфлоу.
 */
export async function forceFinishRound(db: Db, roundId: number): Promise<ForceFinishResult> {
  const roundRows = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
  const round = roundRows[0];
  if (!round || round.state === "finished") {
    return { refunded: 0, wasFinished: true };
  }

  const betRows = await db
    .select({ id: bets.id, customerId: bets.customerId, amount: bets.amount, isWin: bets.isWin })
    .from(bets)
    .where(and(eq(bets.roundId, roundId), isNull(bets.isWin)));

  const affected = new Set<string>();
  await inTransaction(db, async (tx) => {
    for (const b of betRows) {
      await tx.update(bets).set({ awardAmount: b.amount, isWin: false }).where(eq(bets.id, b.id));
      await credit(tx, b.customerId, Number(b.amount), "Refund", {
        sourceType: "force_finish",
        sourceId: { roundId, betId: b.id },
      });
      affected.add(b.customerId);
    }
    await tx
      .update(rounds)
      .set({ state: "finished", finishedAt: new Date() })
      .where(eq(rounds.id, roundId));
  });
  return { refunded: affected.size, wasFinished: false };
}
