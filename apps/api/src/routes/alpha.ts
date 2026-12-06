import { and, eq, gte } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { credit, featureFlags, getBalance, inTransaction, type Db, ledgerEntries } from "@toys/store";
import { requireAuth } from "../auth.js";

/**
 * Альфа-кран звёзд: фиче-флаг alpha_faucet.
 * Баланс ниже threshold → единовременно доливаем до topUpTo, раз в сутки (UTC).
 * Настоящие звёзды появятся при включении stars_payments — кран выключим флагом.
 */
export function registerAlphaRoutes(app: FastifyInstance, db: Db): void {
  app.get("/alpha/status", { preHandler: requireAuth }, async (req) => {
    const customerId = req.customer?.customerId as string;
    const rows = await db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.code, "alpha_faucet"))
      .limit(1);
    const flag = rows[0];
    const payload = (flag?.payload ?? {}) as { threshold?: number; topUpTo?: number };
    const threshold = payload.threshold ?? 200;
    const topUpTo = payload.topUpTo ?? 500;
    const balance = await getBalance(db, customerId);
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const claimed = await db
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.customerId, customerId),
          eq(ledgerEntries.sourceType, "alpha_faucet"),
          gte(ledgerEntries.createdAt, startOfDay),
        ),
      )
      .limit(1);
    return {
      faucetOn: flag?.isEnabled ?? false,
      claimedToday: Boolean(claimed[0]),
      threshold,
      topUpTo,
      balance: Number(balance),
    };
  });

  app.post(
    "/alpha/claim",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
    },
    async (req, reply) => {
      const customerId = req.customer?.customerId as string;
      const rows = await db
        .select()
        .from(featureFlags)
        .where(eq(featureFlags.code, "alpha_faucet"))
        .limit(1);
      const flag = rows[0];
      if (!flag?.isEnabled) {
        return reply.code(403).send({ code: "faucet_disabled", message: "Кран звёзд выключен" });
      }
      const payload = (flag.payload ?? {}) as { threshold?: number; topUpTo?: number };
      const threshold = payload.threshold ?? 200;
      const topUpTo = payload.topUpTo ?? 500;

      const balance = await getBalance(db, customerId);
      if (balance >= BigInt(threshold)) {
        return reply.code(409).send({
          code: "enough_stars",
          message: `Звёзд хватает (${balance}) — кран выручает при балансе ниже ${threshold}`,
        });
      }

      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const claimed = await db
        .select({ id: ledgerEntries.id })
        .from(ledgerEntries)
        .where(
          and(
            eq(ledgerEntries.customerId, customerId),
            eq(ledgerEntries.sourceType, "alpha_faucet"),
            gte(ledgerEntries.createdAt, startOfDay),
          ),
        )
        .limit(1);
      if (claimed[0]) {
        return reply
          .code(409)
          .send({ code: "already_claimed", message: "Сегодня уже получал — приходи завтра" });
      }

      const amount = Math.max(1, topUpTo - Number(balance));
      await inTransaction(db, async (tx) => {
        await credit(tx, customerId, amount, "Bonus", {
          sourceType: "alpha_faucet",
          sourceId: { day: startOfDay.toISOString().slice(0, 10), threshold, topUpTo },
        });
      });
      const newBalance = await getBalance(db, customerId);
      return { amount, balance: Number(newBalance) };
    },
  );
}
