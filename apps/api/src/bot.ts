import type { Client } from "@temporalio/client";
import type { Db } from "@toys/store";
import { customers, featureFlags } from "@toys/store";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "./auth.js";
import { env } from "./env.js";

/**
 * Telegram-бот (docs/04, 3.7): пополнение звёзд (Stars-инвойсы),
 * webhook платежей (идемпотентно через Temporal), рассылки админа.
 * Без TELEGRAM_BOT_TOKEN всё возвращает 503 — игра работает без него.
 */

const API = "https://api.telegram.org/bot";

export function botAvailable(): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN);
}

async function tgCall(
  method: string,
  body?: unknown,
): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const res = await fetch(`${API}${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return (await res.json()) as { ok: boolean; result?: unknown; description?: string };
}

export async function createStarsInvoiceLink(customerId: string, stars: number): Promise<string> {
  const res = await tgCall("createInvoiceLink", {
    title: "Пополнение звёзд",
    description: `${stars} звёзд для Toys`,
    payload: JSON.stringify({ customerId, stars }),
    currency: "XTR",
    prices: [{ label: "stars", amount: stars }],
  });
  if (!res.ok || typeof res.result !== "string") {
    throw new Error(res.description ?? "invoice failed");
  }
  return res.result;
}

/** Рассылка всем реальным игрокам (админка). Батчи по 25 с паузой — лимиты Telegram. */
export async function broadcastMessage(
  db: Db,
  text: string,
): Promise<{ sent: number; failed: number }> {
  const users = await db
    .select({ telegramUserId: customers.telegramUserId })
    .from(customers)
    .where(eq(customers.isBot, false));
  let sent = 0;
  let failed = 0;
  for (const u of users) {
    const res = await tgCall("sendMessage", {
      chat_id: u.telegramUserId.toString(),
      text,
      parse_mode: "HTML",
    });
    if (res.ok) {
      sent++;
    } else {
      failed++;
    }
    if (sent % 25 === 0) {
      await new Promise((r) => setTimeout(r, 1100));
    }
  }
  return { sent, failed };
}

const PaymentUpdateSchema = z.object({
  message: z
    .object({
      success_payment: z
        .object({
          invoice_payload: z.string(),
          total_amount: z.number().int().positive(),
          telegram_payment_charge_id: z.string().min(1),
          from: z.object({ id: z.number() }),
        })
        .optional(),
    })
    .optional(),
});

export function registerBotRoutes(
  app: FastifyInstance,
  db: Db,
  temporal: () => Promise<Client>,
): void {
  // Webhook платежей (prod): сверяем secret_token из env
  app.post("/bot/webhook", async (req, reply) => {
    const secret = req.headers["x-telegram-bot-api-secret-token"];
    if (
      !botAvailable() ||
      !process.env.TELEGRAM_WEBHOOK_SECRET ||
      process.env.TELEGRAM_WEBHOOK_SECRET === "local-dev" ||
      secret !== process.env.TELEGRAM_WEBHOOK_SECRET
    ) {
      return reply.code(401).send({ ok: false });
    }
    const update = PaymentUpdateSchema.safeParse(req.body);
    const payment = update.success ? update.data.message?.success_payment : undefined;
    if (!payment) {
      return reply.send({ ok: true });
    }
    let customerId: string | undefined;
    const customerRows = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.telegramUserId, BigInt(payment.from.id)))
      .limit(1);
    customerId = customerRows[0]?.id;
    if (!customerId) {
      const payload = safeParsePayload(payment.invoice_payload);
      customerId = payload?.customerId;
    }
    if (customerId) {
      // Идемпотентно: workflowId = payment-<charge_id>; повторная доставка не дублирует
      const client = await temporal();
      await client.workflow
        .start("paymentCreditWorkflow", {
          workflowId: `payment-${payment.telegram_payment_charge_id}`,
          args: [
            {
              customerId,
              chargeId: payment.telegram_payment_charge_id,
              amount: payment.total_amount,
            },
          ],
          taskQueue: "toys-main",
        })
        .catch(() => undefined);
    }
    return reply.send({ ok: true });
  });

  // Пополнение звёзд из Mini App: ссылка на Stars-инвойс.
  // Альфа: флаг stars_payments выключен — реальные платежи закрыты.
  app.post("/topup", { preHandler: requireAuth }, async (req, reply) => {
    const paymentsFlag = await db
      .select({ isEnabled: featureFlags.isEnabled })
      .from(featureFlags)
      .where(eq(featureFlags.code, "stars_payments"))
      .limit(1);
    if (
      !paymentsFlag[0]?.isEnabled ||
      !process.env.TELEGRAM_WEBHOOK_SECRET ||
      process.env.TELEGRAM_WEBHOOK_SECRET === "local-dev"
    ) {
      return reply.code(503).send({
        code: "payments_disabled",
        message: "Альфа-версия: звёзды начисляются бесплатно в магазине",
      });
    }
    if (!botAvailable()) {
      return reply
        .code(503)
        .send({ code: "bot_unavailable", message: "пополнение скоро появится" });
    }
    const body = z.object({ stars: z.number().int().min(1).max(10000) }).safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ code: "invalid_request", message: "1–10000 звёзд" });
    }
    try {
      const url = await createStarsInvoiceLink(req.customer?.customerId as string, body.data.stars);
      return { url };
    } catch (err) {
      return reply
        .code(502)
        .send({ code: "invoice_failed", message: err instanceof Error ? err.message : "ошибка" });
    }
  });
}

function safeParsePayload(raw: string): { customerId?: string; stars?: number } | null {
  try {
    return JSON.parse(raw) as { customerId?: string; stars?: number };
  } catch {
    return null;
  }
}
