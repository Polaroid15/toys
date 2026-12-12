import type { Db } from "@toys/store";
import { credit, inTransaction, ledgerEntries, customers } from "@toys/store";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  AuthError,
  issueToken,
  upsertDevCustomer,
  upsertTelegramCustomer,
  validateInitData,
} from "../auth.js";
import { env } from "../env.js";

const SIGNUP_GIFT = 1000;

const LocationBody = z
  .object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    accuracyM: z.number().min(0).max(100_000).optional(),
    source: z.enum(["telegram", "browser"]),
  })
  .nullable();

const TelegramAuthBody = z.object({
  initData: z.string().min(1).max(4096),
  location: LocationBody.optional(),
});
const DevAuthBody = z.object({
  telegramUserId: z.coerce.bigint(),
  username: z.string().min(2).max(100).optional(),
  admin: z.boolean().optional(),
});

export function registerAuthRoutes(app: FastifyInstance, db: Db): void {
  app.post(
    "/auth/telegram",
    { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (req, reply) => {
    if (!env.TELEGRAM_BOT_TOKEN) {
      return reply.code(503).send({
        code: "telegram_unavailable",
        message: "TELEGRAM_BOT_TOKEN is not configured; use dev auth in development",
      });
    }
    const parsed = TelegramAuthBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_request", message: "initData required" });
    }
    try {
      const { user, authDate, referralCode } = validateInitData(
        parsed.data.initData,
        env.TELEGRAM_BOT_TOKEN,
        env.TELEGRAM_AUTH_MAX_AGE_SEC,
      );
      const customer = await upsertTelegramCustomer(db, {
        telegramUserId: BigInt(user.id),
        tgUser: user,
        authDate,
        location: parsed.data.location ?? null,
        referralCode: referralCode ?? null,
      });
      await giveSignupGiftOnce(db, customer.id);
      // антифрод: реальный IP клиента (за туннелем req.ip = loopback)
      const clientIp = (req.headers["cf-connecting-ip"] as string) ?? req.ip;
      await db.update(customers).set({ lastIp: clientIp }).where(eq(customers.id, customer.id));
      const telegramUserId = BigInt(user.id);
      const token = await issueToken({
        customerId: customer.id,
        telegramUserId,
        username: customer.username,
        isAdmin: env.ADMIN_TELEGRAM_IDS.includes(telegramUserId),
      });
      return { token };
    } catch (err) {
      if (err instanceof AuthError) {
        return reply.code(401).send({ code: "auth_failed", message: err.message });
      }
        throw err;
      }
    },
  );

  app.post(
    "/auth/dev",
    { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (req, reply) => {
    if (!env.ALLOW_DEV_AUTH) {
      return reply.code(404).send({ code: "not_found", message: "not available" });
    }
    const parsed = DevAuthBody.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ code: "invalid_request", message: parsed.error.issues[0]?.message });
    }
    const { telegramUserId, username, admin } = parsed.data;
    const customer = await upsertDevCustomer(db, telegramUserId, username ?? null);
    await giveSignupGiftOnce(db, customer.id);
    const clientIp = (req.headers["cf-connecting-ip"] as string) ?? req.ip;
    await db.update(customers).set({ lastIp: clientIp }).where(eq(customers.id, customer.id));
    const token = await issueToken({
      customerId: customer.id,
      telegramUserId,
      username: customer.username,
      isAdmin: admin === true || env.ADMIN_TELEGRAM_IDS.includes(telegramUserId),
    });
      return { token };
    },
  );
}

/** Стартовый подарок 1000 звёзд — один на клиента, за первую запись в журнал. */
async function giveSignupGiftOnce(db: Db, customerId: string): Promise<void> {
  await inTransaction(db, async (tx) => {
    const existing = await tx
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.customerId, customerId), eq(ledgerEntries.kind, "Gift")))
      .limit(1);
    if (existing.length === 0) {
      await credit(tx, customerId, SIGNUP_GIFT, "Gift", { sourceType: "signup" });
    }
  });
}
