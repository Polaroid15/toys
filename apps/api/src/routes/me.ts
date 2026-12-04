import type { MeResponse } from "@toys/shared";
import type { Db } from "@toys/store";
import { choices, customers, getBalance, pointsEntries } from "@toys/store";
import { and, countDistinct, eq, max, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";

const UpdateMeBody = z.object({
  username: z.string().trim().min(2).max(32),
});

export function registerMeRoutes(app: FastifyInstance, db: Db): void {
  app.get("/me", { preHandler: requireAuth }, async (req): Promise<MeResponse> => {
    const customerId = req.customer?.customerId as string;

    const [customer, balance, pointsRows, playRows, bestWinRows] = await Promise.all([
      db
        .select({ tg: customers.telegramUserId, username: customers.username })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1),
      getBalance(db, customerId),
      db
        .select({ total: sql<number>`coalesce(sum(${pointsEntries.points}), 0)::int` })
        .from(pointsEntries)
        .where(eq(pointsEntries.customerId, customerId)),
      db
        .select({ rounds: countDistinct(choices.roundId) })
        .from(choices)
        .where(eq(choices.customerId, customerId)),
      db
        .select({ best: max(choices.awardAmount) })
        .from(choices)
        .where(and(eq(choices.customerId, customerId), eq(choices.isWin, true))),
    ]);

    return {
      customerId,
      telegramUserId: (customer[0]?.tg ?? 0n).toString(),
      username: customer[0]?.username ?? null,
      balance: Number(balance),
      totalPoints: pointsRows[0]?.total ?? 0,
      roundsPlayed: playRows[0]?.rounds ?? 0,
      bestPrize: Number(bestWinRows[0]?.best ?? 0n),
      isAdmin: req.customer?.isAdmin ?? false,
    };
  });

  app.patch("/me", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = UpdateMeBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_request", message: "username: 2–32 символов" });
    }
    const customerId = req.customer?.customerId as string;
    const updated = await db
      .update(customers)
      .set({ username: parsed.data.username })
      .where(eq(customers.id, customerId))
      .returning({ username: customers.username });
    if (!updated[0]) {
      return reply.code(404).send({ code: "not_found", message: "customer not found" });
    }
    return { ok: true, username: updated[0].username };
  });
}
