import { randomBytes } from "node:crypto";
import type { MeResponse } from "@toys/shared";
import type { Db } from "@toys/store";
import { choices, customers, getBalance, pointsEntries } from "@toys/store";
import { and, countDistinct, eq, isNull, max, sql } from "drizzle-orm";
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
        .select({
          tg: customers.telegramUserId,
          username: customers.username,
          referralCode: customers.referralCode,
          termsAcceptedAt: customers.termsAcceptedAt,
          remindersEnabled: customers.remindersEnabled,
        })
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

    // Реферальный код: генерируем при первом запросе профиля
    let code: string | null = customer[0]?.referralCode ?? null;
    if (!code) {
      // генерируем и пишем; при коллизии уникального индекса — ещё попытка
      for (let attempt = 0; attempt < 3 && !code; attempt++) {
        const candidate = generateReferralCode();
        const updated = await db
          .update(customers)
          .set({ referralCode: candidate })
          .where(and(eq(customers.id, customerId), isNull(customers.referralCode)))
          .returning({ referralCode: customers.referralCode });
        code = updated[0]?.referralCode ?? null;
      }
    }

    return {
      customerId,
      telegramUserId: (customer[0]?.tg ?? 0n).toString(),
      username: customer[0]?.username ?? null,
      balance: Number(balance),
      totalPoints: pointsRows[0]?.total ?? 0,
      roundsPlayed: playRows[0]?.rounds ?? 0,
      bestPrize: Number(bestWinRows[0]?.best ?? 0n),
      referralCode: code,
      isAdmin: req.customer?.isAdmin ?? false,
      // повторный акцепт требуется при обновлении версии соглашения
      termsNeedAccept: !customer[0]?.termsAcceptedAt,
      remindersEnabled: customer[0]?.remindersEnabled ?? false,
    };
  });

  app.patch(
    "/me/reminders",
    { preHandler: requireAuth },
    async (req, reply): Promise<{ remindersEnabled: boolean }> => {
      const customerId = req.customer?.customerId as string;
      const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ code: "invalid_request", message: "enabled: boolean" });
      }
      await db
        .update(customers)
        .set({ remindersEnabled: parsed.data.enabled })
        .where(eq(customers.id, customerId));
      return { remindersEnabled: parsed.data.enabled };
    },
  );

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

function generateReferralCode(): string {
  return randomBytes(6).toString("base64url").slice(0, 8);
}
