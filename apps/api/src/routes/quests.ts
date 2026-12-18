import {
  choices,
  credit,
  customerDailyRewards,
  type Db,
  debit,
  featureFlags,
  getBalance,
  inTransaction,
  ledgerEntries,
} from "@toys/store";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth.js";
import { utcStartOfDay, withClaimLock } from "../fraudGuard.js";

const QUEST_GOAL = 3;
const QUEST_REWARD = 2;
const REVIVE_COST = 3;
const REVIVE_MIN_STREAK = 3;

async function questsFlagOn(db: Db): Promise<boolean> {
  const rows = await db
    .select({ isEnabled: featureFlags.isEnabled })
    .from(featureFlags)
    .where(eq(featureFlags.code, "quests"))
    .limit(1);
  return rows[0]?.isEnabled ?? false;
}

function dayString(offsetDays: number): string {
  const d = utcStartOfDay();
  d.setUTCDate(d.getUTCDate() - offsetDays);
  return d.toISOString().slice(0, 10);
}

/** Удержание: квест дня и воскресение стрика (тратят альфа-кэпсы). */
export function registerQuestRoutes(app: FastifyInstance, db: Db): void {
  app.get("/quests/today", { preHandler: requireAuth }, async (req) => {
    const customerId = req.customer?.customerId as string;
    const today = utcStartOfDay();
    const madeRows = await db
      .select({ made: sql<number>`count(distinct ${choices.roundId})::int` })
      .from(choices)
      .where(and(eq(choices.customerId, customerId), gte(choices.createdAt, today)));
    const claimedRows = await db
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.customerId, customerId),
          eq(ledgerEntries.sourceType, "quest_day"),
          gte(ledgerEntries.createdAt, today),
        ),
      )
      .limit(1);
    return {
      flagOn: await questsFlagOn(db),
      goal: QUEST_GOAL,
      reward: QUEST_REWARD,
      made: madeRows[0]?.made ?? 0,
      claimed: Boolean(claimedRows[0]),
    };
  });

  app.post(
    "/quests/claim",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
    },
    async (req, reply) => {
      const customerId = req.customer?.customerId as string;
      if (!(await questsFlagOn(db))) {
        return reply.code(403).send({ code: "quests_disabled", message: "Квесты выключены" });
      }
      // Конкурентность: проверка и начисление — под advisory-локом
      const result = await withClaimLock(db, `${customerId}:quest_day`, async (tx) => {
        const today = utcStartOfDay();
        const madeRows = await tx
          .select({ made: sql<number>`count(distinct ${choices.roundId})::int` })
          .from(choices)
          .where(and(eq(choices.customerId, customerId), gte(choices.createdAt, today)));
        const made = madeRows[0]?.made ?? 0;
        if (made < QUEST_GOAL) {
          return {
            incomplete: true as const,
            message: `Гонок с поддержкой — ${made} из ${QUEST_GOAL}`,
          };
        }
        const claimed = await tx
          .select({ id: ledgerEntries.id })
          .from(ledgerEntries)
          .where(
            and(
              eq(ledgerEntries.customerId, customerId),
              eq(ledgerEntries.sourceType, "quest_day"),
              gte(ledgerEntries.createdAt, today),
            ),
          )
          .limit(1);
        if (claimed[0]) {
          return { claimed: true as const };
        }
        await credit(tx, customerId, QUEST_REWARD, "Bonus", {
          sourceType: "quest_day",
          sourceId: { day: today.toISOString().slice(0, 10) },
        });
        const balance = await getBalance(tx as unknown as import("@toys/store").Db, customerId);
        return { amount: QUEST_REWARD, balance: Number(balance) };
      });
      if ("incomplete" in result) {
        return reply.code(409).send({ code: "quest_incomplete", message: result.message });
      }
      if ("claimed" in result) {
        return reply.code(409).send({ code: "already_claimed", message: "Квест уже забран" });
      }
      return result;
    },
  );

  app.get("/streak/revive-status", { preHandler: requireAuth }, async (req) => {
    const customerId = req.customer?.customerId as string;
    const last = await lastDailyReward(db, customerId);
    const needRevive = Boolean(
      last && last.claimedDay === dayString(2) && last.streak >= REVIVE_MIN_STREAK,
    );
    const balance = await getBalance(db, customerId);
    return {
      needRevive,
      streak: last?.streak ?? 0,
      cost: REVIVE_COST,
      affordable: balance >= BigInt(REVIVE_COST),
    };
  });

  app.post(
    "/streak/revive",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
    },
    async (req, reply) => {
      const customerId = req.customer?.customerId as string;
      const last = await lastDailyReward(db, customerId);
      // Только «пропустил вчера» и стрик достаточно длинный; один раз на пропуск —
      // после вставки claimedDay станет «вчера» и needRevive сам снимется.
      if (!last || last.claimedDay !== dayString(2) || last.streak < REVIVE_MIN_STREAK) {
        return reply.code(409).send({ code: "revive_not_needed", message: "Стрик в порядке" });
      }
      const balance = await getBalance(db, customerId);
      if (balance < BigInt(REVIVE_COST)) {
        return reply.code(402).send({
          code: "insufficient_funds",
          message: `Нужно ${REVIVE_COST} кэпсов — получи в Магазине`,
        });
      }
      const revivedStreak = last.streak + 1;
      try {
        await inTransaction(db, async (tx) => {
          await debit(tx, customerId, REVIVE_COST, "Choice", {
            sourceType: "streak_revive",
            sourceId: { day: dayString(1), revivedStreak },
          });
          // склейка: вчерашний день считается забранным
          await tx.insert(customerDailyRewards).values({
            customerId,
            claimedDay: dayString(1),
            streak: revivedStreak,
            amount: 0n,
          });
        });
      } catch {
        return reply.code(409).send({ code: "already_revived", message: "Стрик уже восстановлен" });
      }
      const newBalance = await getBalance(db, customerId);
      return { streak: revivedStreak, balance: Number(newBalance) };
    },
  );
}

async function lastDailyReward(db: Db, customerId: string) {
  const rows = await db
    .select({ claimedDay: customerDailyRewards.claimedDay, streak: customerDailyRewards.streak })
    .from(customerDailyRewards)
    .where(eq(customerDailyRewards.customerId, customerId))
    .orderBy(desc(customerDailyRewards.claimedDay))
    .limit(1);
  return rows[0] ?? null;
}
