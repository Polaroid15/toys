import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "./client.js";
import { choices, customers, rounds } from "./schema.js";
import { credit, inTransaction } from "./wallet.js";

export type ForceFinishResult = { refunded: number; wasFinished: boolean };

/**
 * Админский force-finish (docs/03, ранбук): возврат незавершённых выборов
 * и закрытие раунда. Вызывается после отмены воркфлоу.
 * Боты (is_bot) — только пометка выбора, без движения кошелька.
 */
export async function forceFinishRound(db: Db, roundId: number): Promise<ForceFinishResult> {
  return inTransaction(db, async (tx) => {
    const roundRows = await tx
      .select()
      .from(rounds)
      .where(eq(rounds.id, roundId))
      .for("update")
      .limit(1);
    const round = roundRows[0];
    if (!round || round.state === "finished") {
      return { refunded: 0, wasFinished: true };
    }

    const choiceRows = await tx
      .select({
        id: choices.id,
        customerId: choices.customerId,
        amount: choices.amount,
        isWin: choices.isWin,
        isBot: customers.isBot,
      })
      .from(choices)
      .innerJoin(customers, eq(customers.id, choices.customerId))
      .where(and(eq(choices.roundId, roundId), isNull(choices.isWin)));

    const affected = new Set<string>();

    for (const c of choiceRows) {
      await tx
        .update(choices)
        .set({ awardAmount: c.amount, isWin: false })
        .where(eq(choices.id, c.id));
      if (c.isBot) {
        continue; // боты без возврата: выбор помечен, кошелёк не трогается
      }
      await credit(tx, c.customerId, Number(c.amount), "Refund", {
        sourceType: "force_finish",
        sourceId: { roundId, choiceId: c.id },
      });
      affected.add(c.customerId);
    }
    await tx
      .update(rounds)
      .set({ state: "finished", finishedAt: new Date() })
      .where(eq(rounds.id, roundId));
    return { refunded: affected.size, wasFinished: false };
  });
}
