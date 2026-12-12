import { and, eq, gte } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { credit, featureFlags, getBalance, inTransaction, type Db, ledgerEntries } from "@toys/store";
import { clientIpOf, perIpClaimsToday, utcStartOfDay } from "../fraudGuard.js";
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

  // Сюрприз дня (лобби): случайный бонус 25–150 кэпсов, раз в сутки на аккаунт
  // и не более 3 выдач в сутки на один IP (антифрод, docs/legal/terms-ru.md п. 6.1).
  app.get("/alpha/surprise", { preHandler: requireAuth }, async (req) => {
    const customerId = req.customer?.customerId as string;
    const flagOn = await faucetFlagOn(db);
    const startOfDay = utcStartOfDay();
    const claimed = await db
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.customerId, customerId),
          eq(ledgerEntries.sourceType, "alpha_surprise"),
          gte(ledgerEntries.createdAt, startOfDay),
        ),
      )
      .limit(1);
    return { surpriseOn: flagOn, claimedToday: Boolean(claimed[0]) };
  });

  app.post(
    "/alpha/surprise/claim",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
    },
    async (req, reply) => {
      const customerId = req.customer?.customerId as string;
      const ip = clientIpOf(req);
      const flagOn = await faucetFlagOn(db);
      if (!flagOn) {
        return reply.code(403).send({ code: "surprise_disabled", message: "Сюрприз выключен" });
      }
      const startOfDay = utcStartOfDay();
      const claimed = await db
        .select({ id: ledgerEntries.id })
        .from(ledgerEntries)
        .where(
          and(
            eq(ledgerEntries.customerId, customerId),
            eq(ledgerEntries.sourceType, "alpha_surprise"),
            gte(ledgerEntries.createdAt, startOfDay),
          ),
        )
        .limit(1);
      if (claimed[0]) {
        return reply
          .code(409)
          .send({ code: "already_claimed", message: "Сюрприз уже получен — приходи завтра" });
      }
      const ipGuard = await perIpClaimsToday(db, ip, "alpha_surprise", 3);
      if (!ipGuard.ok) {
        return reply.code(429).send({
          code: "ip_limit",
          message: "Слишком много сюрпризов с одной сети — это не случайно",
        });
      }
      const amount = 25 + Math.floor(Math.random() * 126);
      await inTransaction(db, async (tx) => {
        await credit(tx, customerId, amount, "Bonus", {
          sourceType: "alpha_surprise",
          sourceId: { day: startOfDay.toISOString().slice(0, 10), ip },
        });
      });
      const balance = await getBalance(db, customerId);
      return { amount, balance: Number(balance) };
    },
  );
}

async function faucetFlagOn(db: Db): Promise<boolean> {
  const rows = await db
    .select({ isEnabled: featureFlags.isEnabled })
    .from(featureFlags)
    .where(eq(featureFlags.code, "alpha_faucet"))
    .limit(1);
  return rows[0]?.isEnabled ?? false;
}
