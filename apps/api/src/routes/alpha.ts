import { and, eq, gte } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { credit, featureFlags, getBalance, inTransaction, type Db, ledgerEntries } from "@toys/store";
import { clientIpOf, perIpClaimsToday, withClaimLock, utcStartOfDay } from "../fraudGuard.js";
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

      // Конкурентность двух устройств: проверки и начисление — под advisory-локом
      const result = await withClaimLock(db, `${customerId}:alpha_faucet`, async (tx) => {
        const balance = await getBalance(tx as unknown as Db, customerId);
        if (balance >= BigInt(threshold)) {
          return { conflict: "enough_stars" as const, message: `Кэпсов хватает (${balance}) — кран выручает при балансе ниже ${threshold}` };
        }
        const startOfDay = new Date();
        startOfDay.setUTCHours(0, 0, 0, 0);
        const claimed = await tx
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
          return { conflict: "already_claimed" as const, message: "Сегодня уже получал — приходи завтра" };
        }
        const amount = Math.max(1, topUpTo - Number(balance));
        await credit(tx, customerId, amount, "Bonus", {
          sourceType: "alpha_faucet",
          sourceId: { day: startOfDay.toISOString().slice(0, 10), threshold, topUpTo },
        });
        return { amount, balance: Number(balance) };
      });
      if ("conflict" in result) {
        return reply.code(409).send({ code: result.conflict, message: result.message });
      }
      return result;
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
      // Конкурентность: все проверки и начисление — под advisory-локом
      const result = await withClaimLock(db, `${customerId}:alpha_surprise`, async (tx) => {
        const startOfDay = utcStartOfDay();
        const claimed = await tx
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
          return { conflict: "already_claimed" as const, message: "Сюрприз уже получен — приходи завтра" };
        }
        const ipGuard = await perIpClaimsToday(tx as unknown as Db, ip, "alpha_surprise", 3);
        if (!ipGuard.ok) {
          return { conflict: "ip_limit" as const, message: "Слишком много сюрпризов с одной сети — это не случайно" };
        }
        const amount = 25 + Math.floor(Math.random() * 126);
        await credit(tx, customerId, amount, "Bonus", {
          sourceType: "alpha_surprise",
          sourceId: { day: startOfDay.toISOString().slice(0, 10), ip },
        });
        const balance = await getBalance(tx as unknown as Db, customerId);
        return { amount, balance: Number(balance) };
      });
      if ("conflict" in result) {
        return reply.code(result.conflict === "ip_limit" ? 429 : 409).send({
          code: result.conflict,
          message: result.message,
        });
      }
      return result;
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
