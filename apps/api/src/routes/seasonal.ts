import { isEventActive, isFeatureActive } from "@toys/game-core";
import type { Db } from "@toys/store";
import {
  credit,
  customerGiftClaims,
  featureFlags,
  getBalance,
  inTransaction,
  seasonalEvents,
} from "@toys/store";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { publishBalanceEvent } from "../choices.js";
import { getActiveEvent } from "../theme.js";

const GIFT_FLAG = "gift";
const DEFAULT_GIFT_AMOUNT = 100;

export type FeaturesActiveResponse = {
  gift: { active: boolean; eventCode: string | null; claimedToday: boolean; amount: number };
};

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function registerSeasonalRoutes(app: FastifyInstance, db: Db): void {
  app.get(
    "/features/active",
    { preHandler: requireAuth },
    async (req): Promise<FeaturesActiveResponse> => {
      const customerId = req.customer?.customerId as string;
      const now = Date.now();
      const activeEvent = await getActiveEvent(db);

      const flag = (
        await db.select().from(featureFlags).where(eq(featureFlags.code, GIFT_FLAG)).limit(1)
      )[0];
      const evRow = flag?.requiredEventCode
        ? (
            await db
              .select()
              .from(seasonalEvents)
              .where(eq(seasonalEvents.code, flag.requiredEventCode))
              .limit(1)
          )[0]
        : undefined;

      const active = isFeatureActive({
        flagEnabled: flag?.isEnabled ?? false,
        event:
          evRow && activeEvent
            ? {
                startsAt: evRow.startsAt.getTime(),
                endsAt: evRow.endsAt.getTime(),
                enabled: evRow.isEnabled,
              }
            : null,
        requiredEventCode: flag?.requiredEventCode ?? null,
        activeEventCode: activeEvent?.code ?? null,
        now,
      });

      let claimedToday = false;
      if (active && flag?.requiredEventCode) {
        const rows = await db
          .select({ id: customerGiftClaims.id })
          .from(customerGiftClaims)
          .where(
            and(
              eq(customerGiftClaims.customerId, customerId),
              eq(customerGiftClaims.eventCode, flag.requiredEventCode),
              eq(customerGiftClaims.claimedDay, todayUtc()),
            ),
          )
          .limit(1);
        claimedToday = rows.length > 0;
      }

      const payload = (flag?.payload as { amount?: number } | undefined) ?? {};
      return {
        gift: {
          active: active && !claimedToday,
          eventCode: active ? (flag?.requiredEventCode ?? null) : null,
          claimedToday,
          amount: payload.amount ?? DEFAULT_GIFT_AMOUNT,
        },
      };
    },
  );

  app.post("/gifts/claim", { preHandler: requireAuth }, async (req, reply) => {
    const customerId = req.customer?.customerId as string;
    const now = Date.now();

    const flag = (
      await db.select().from(featureFlags).where(eq(featureFlags.code, GIFT_FLAG)).limit(1)
    )[0];
    if (!flag?.isEnabled) {
      return reply
        .code(409)
        .send({ code: "feature_inactive", message: "подарки сейчас недоступны" });
    }
    const ev = flag.requiredEventCode
      ? (
          await db
            .select()
            .from(seasonalEvents)
            .where(eq(seasonalEvents.code, flag.requiredEventCode))
            .limit(1)
        )[0]
      : undefined;
    const active = isEventActive(
      ev
        ? { startsAt: ev.startsAt.getTime(), endsAt: ev.endsAt.getTime(), enabled: ev.isEnabled }
        : null,
      now,
    );
    if (!active) {
      return reply.code(409).send({ code: "event_inactive", message: "ивент не активен" });
    }
    const eventCode = flag.requiredEventCode as string;
    const payload = (flag.payload as { amount?: number } | undefined) ?? {};
    const amount = z
      .number()
      .int()
      .positive()
      .catch(DEFAULT_GIFT_AMOUNT)
      .parse(payload.amount ?? DEFAULT_GIFT_AMOUNT);
    const today = todayUtc();

    const result = await inTransaction(db, async (tx) => {
      const inserted = await tx
        .insert(customerGiftClaims)
        .values({ customerId, eventCode, claimedDay: today, amount: BigInt(amount) })
        .onConflictDoNothing()
        .returning({ id: customerGiftClaims.id });
      if (!inserted[0]) {
        return { claimed: false as const };
      }
      const newBalance = await credit(tx, customerId, amount, "Gift", {
        sourceType: "event_gift",
        sourceId: { eventCode, day: today },
      });
      return { claimed: true as const, amount, balance: Number(newBalance) };
    });

    if (!result.claimed) {
      return reply
        .code(409)
        .send({ code: "already_claimed", message: "подарок уже забран сегодня" });
    }
    const balance = Number(await getBalance(db, customerId));
    await publishBalanceEvent(customerId, balance);
    return { amount: result.amount, balance };
  });
}
