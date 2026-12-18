import { randomBytes } from "node:crypto";
import { LocalGuestInput, LocalGuestSession } from "@toys/shared";
import type { Db } from "@toys/store";
import { credit, customers, inTransaction, ledgerEntries } from "@toys/store";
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

const SIGNUP_GIFT = 300;

const TelegramAuthBody = z.object({
  initData: z.string().min(1).max(4096),
});
const DevAuthBody = z.object({
  telegramUserId: z.coerce.bigint(),
  username: z.string().min(2).max(100).optional(),
  admin: z.boolean().optional(),
});

export function registerAuthRoutes(app: FastifyInstance, db: Db): void {
  if (env.NODE_ENV === "development" && env.LOCAL_GUEST) {
    app.post(
      "/auth/local",
      { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
      async (req, reply) => {
        if (
          !["localhost:3000", "127.0.0.1:3000"].includes(req.headers.host ?? "") ||
          req.headers.origin !== `http://${req.headers.host}` ||
          !LocalGuestInput.safeParse(req.body).success
        ) {
          return reply.code(403).send({ code: "local_only" });
        }
        // Отдельное пространство идентификаторов. Клиент не выбирает аккаунт или права.
        const id = -BigInt("0x" + randomBytes(7).toString("hex")) - 10000000000n;
        const guest = await upsertDevCustomer(db, id, "Гость");
        await giveSignupGiftOnce(db, guest.id);
        const token = await issueToken({
          customerId: guest.id,
          telegramUserId: id,
          username: guest.username,
          isAdmin: false,
        });
        return LocalGuestSession.parse({ token });
      },
    );
  }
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
          location: null,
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

/** Стартовый подарок кэпсов — один на клиента, за первую запись в журнал. */
async function giveSignupGiftOnce(db: Db, customerId: string): Promise<void> {
  await inTransaction(db, async (tx) => {
    await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for("update");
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
