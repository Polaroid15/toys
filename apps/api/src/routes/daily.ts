import type { Db } from "@toys/store";
import { credit, customerDailyRewards, featureFlags, inTransaction } from "@toys/store";
import { desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { publishBalanceEvent } from "../choices.js";

const DEFAULT_LADDER = [1, 1, 1, 2, 2, 3, 4];

const LadderSchema = z.object({
  amounts: z.array(z.number().int().positive()).min(1).max(30).catch(DEFAULT_LADDER),
});

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayUtc(): string {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
}

async function ladderOf(db: Db): Promise<number[]> {
  const rows = await db
    .select()
    .from(featureFlags)
    .where(eq(featureFlags.code, "daily_rewards"))
    .limit(1);
  const flag = rows[0];
  if (!flag?.isEnabled) {
    return [];
  }
  const parsed = LadderSchema.parse((flag.payload as object | undefined) ?? {});
  return parsed.amounts;
}

export function registerDailyRoutes(app: FastifyInstance, db: Db): void {
  app.get("/daily-rewards", { preHandler: requireAuth }, async (req) => {
    const customerId = req.customer?.customerId as string;
    const ladder = await ladderOf(db);
    if (ladder.length === 0) {
      return { active: false };
    }
    const claims = await db
      .select({ claimedDay: customerDailyRewards.claimedDay, streak: customerDailyRewards.streak })
      .from(customerDailyRewards)
      .where(eq(customerDailyRewards.customerId, customerId))
      .orderBy(desc(customerDailyRewards.id))
      .limit(1);
    const last = claims[0];
    const claimedToday = last?.claimedDay === todayUtc();
    // серия продолжается, если последний забор был вчера; иначе начнём с 1
    const currentStreak =
      last && (claimedToday || last.claimedDay === yesterdayUtc()) ? last.streak : 0;
    const nextAmount = ladder[currentStreak % ladder.length] ?? ladder[0] ?? 0;
    return {
      active: true,
      claimedToday,
      streak: currentStreak,
      nextAmount,
      ladder,
    };
  });

  app.post("/daily-rewards/claim", { preHandler: requireAuth }, async (req, reply) => {
    const customerId = req.customer?.customerId as string;
    const ladder = await ladderOf(db);
    if (ladder.length === 0) {
      return reply
        .code(409)
        .send({ code: "feature_inactive", message: "награды сейчас недоступны" });
    }
    const today = todayUtc();
    const claims = await db
      .select({ claimedDay: customerDailyRewards.claimedDay, streak: customerDailyRewards.streak })
      .from(customerDailyRewards)
      .where(eq(customerDailyRewards.customerId, customerId))
      .orderBy(desc(customerDailyRewards.id))
      .limit(1);
    const last = claims[0];
    if (last?.claimedDay === today) {
      return reply
        .code(409)
        .send({ code: "already_claimed", message: "награда за сегодня уже получена" });
    }
    const streak = last && last.claimedDay === yesterdayUtc() ? last.streak + 1 : 1;
    const amount = ladder[(streak - 1) % ladder.length] ?? ladder[0] ?? 1;

    const result = await inTransaction(db, async (tx) => {
      const inserted = await tx
        .insert(customerDailyRewards)
        .values({ customerId, claimedDay: today, streak, amount: BigInt(amount) })
        .onConflictDoNothing()
        .returning({ id: customerDailyRewards.id });
      if (!inserted[0]) {
        return { claimed: false as const };
      }
      const newBalance = await credit(tx, customerId, amount, "Gift", {
        sourceType: "daily_reward",
        sourceId: { day: today, streak },
      });
      return { claimed: true as const, amount, streak, balance: Number(newBalance) };
    });

    if (!result.claimed) {
      return reply
        .code(409)
        .send({ code: "already_claimed", message: "награда за сегодня уже получена" });
    }
    await publishBalanceEvent(customerId, result.balance);
    return { amount: result.amount, streak: result.streak, balance: result.balance };
  });
}
