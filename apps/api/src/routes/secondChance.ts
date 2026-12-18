import { FinishInput, RoundConfigSchema } from "@toys/shared";
import type { Db } from "@toys/store";
import {
  choices,
  credit,
  customerSecondChance,
  featureFlags,
  inTransaction,
  rounds,
} from "@toys/store";
import { and, asc, eq, lt } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { publishBalanceEvent } from "../choices.js";

export function registerSecondChanceRoutes(app: FastifyInstance, db: Db): void {
  /**
   * «Второй шанс» (docs/04, 3.6): после неугаданного раунда возвращаем
   * процент поддержки (флаг second_chance, payload.percent).
   * Один раз на игрока × раунд. На возвраты (никто не угадал) не действует.
   */
  app.post("/second-chance/claim", { preHandler: requireAuth }, async (req, reply) => {
    const customerId = req.customer?.customerId as string;
    const body = FinishInput.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ code: "invalid_request", message: "roundId required" });
    }

    const flagRows = await db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.code, "second_chance"))
      .limit(1);
    const flag = flagRows[0];
    if (!flag?.isEnabled) {
      return reply
        .code(409)
        .send({ code: "feature_inactive", message: "функция сейчас недоступна" });
    }
    const percent = z
      .number()
      .int()
      .min(1)
      .max(100)
      .catch(50)
      .parse((flag.payload as { percent?: number } | undefined)?.percent ?? 50);

    const lostChoices = await db
      .select({
        id: choices.id,
        amount: choices.amount,
        config: rounds.config,
        insured: choices.insured,
      })
      .from(choices)
      .innerJoin(rounds, eq(rounds.id, choices.roundId))
      .where(
        and(
          eq(choices.roundId, body.data.roundId),
          eq(choices.customerId, customerId),
          eq(choices.isWin, false),
          lt(choices.awardAmount, choices.amount),
        ),
      )
      .orderBy(asc(choices.id))
      .limit(1);
    const lost = lostChoices[0];
    if (!lost) {
      return reply.code(409).send({
        code: "not_eligible",
        message: "нет подходящего неугаданного выбора в этом раунде",
      });
    }
    // Кросс-антифрод: страховка уже вернула 50% — второй шанс не суммируется
    if (lost.insured) {
      return reply.code(409).send({
        code: "insured_choice",
        message: "у тебя была страховка — компенсация уже получена",
      });
    }
    if (RoundConfigSchema.parse(lost.config).economyVersion === 2)
      return reply
        .code(409)
        .send({ code: "automatic_return", message: "Возврат уже учтён на финише" });
    const amount = Math.floor((Number(lost.amount) * percent) / 100);
    if (amount <= 0) {
      return reply.code(409).send({ code: "nothing_to_return", message: "возвращать нечего" });
    }

    const result = await inTransaction(db, async (tx) => {
      const inserted = await tx
        .insert(customerSecondChance)
        .values({ customerId, roundId: body.data.roundId, amount: BigInt(amount) })
        .onConflictDoNothing()
        .returning({ id: customerSecondChance.id });
      if (!inserted[0]) {
        return { claimed: false as const };
      }
      const newBalance = await credit(tx, customerId, amount, "Bonus", {
        sourceType: "second_chance",
        sourceId: { roundId: body.data.roundId, choiceId: lost.id, percent },
      });
      return { claimed: true as const, amount, balance: Number(newBalance) };
    });

    if (!result.claimed) {
      return reply
        .code(409)
        .send({ code: "already_claimed", message: "второй шанс уже использован" });
    }
    await publishBalanceEvent(customerId, result.balance);
    return { amount: result.amount, balance: result.balance };
  });
}
