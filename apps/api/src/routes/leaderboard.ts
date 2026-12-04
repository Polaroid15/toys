import { rankLeaderboard } from "@toys/game-core";
import { LEADERBOARD_MIN_POINTS_DEFAULT, LeaderboardResponse } from "@toys/shared";
import type { Db } from "@toys/store";
import { customers, pointsEntries } from "@toys/store";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";

export function registerLeaderboardRoutes(app: FastifyInstance, db: Db): void {
  app.get(
    "/leaderboard",
    { preHandler: requireAuth },
    async (req): Promise<LeaderboardResponse> => {
      const customerId = req.customer?.customerId as string;
      const minPoints = LEADERBOARD_MIN_POINTS_DEFAULT; // Этап 3: из FeatureFlag
      const period = z
        .enum(["day", "all"])
        .default("all")
        .catch("all")
        .parse((req.query as { period?: string }).period);
      const periodStart = period === "day" ? new Date(new Date().toISOString().slice(0, 10)) : null;

      const rows = await db
        .select({
          customerId: pointsEntries.customerId,
          username: customers.username,
          totalPoints: sql<number>`sum(${pointsEntries.points})::int`,
        })
        .from(pointsEntries)
        .innerJoin(customers, eq(customers.id, pointsEntries.customerId))
        .where(
          and(
            eq(customers.isBot, false), // боты не попадают в таблицу
            ...(periodStart ? [gte(pointsEntries.createdAt, periodStart)] : []),
          ),
        )
        .groupBy(pointsEntries.customerId, customers.username)
        .orderBy(desc(sql`sum(${pointsEntries.points})`))
        .limit(100);

      const ranked = rankLeaderboard(
        rows.map((r) => ({ customerId: r.customerId, totalPoints: r.totalPoints ?? 0 })),
        minPoints,
      );

      const myRow = rows.find((r) => r.customerId === customerId);
      const myTotal = myRow?.totalPoints ?? 0;
      const myRanked = ranked.find((e) => e.customerId === customerId);

      return LeaderboardResponse.parse({
        minPoints,
        entries: ranked
          .filter((e) => e.onBoard)
          .map((e) => ({
            rank: e.rank,
            customerId: e.customerId,
            username: rows.find((r) => r.customerId === e.customerId)?.username ?? null,
            totalPoints: e.totalPoints,
          })),
        me: {
          customerId,
          totalPoints: myTotal,
          onBoard: myRanked?.onBoard ?? false,
          rank: myRanked?.rank ?? null,
        },
      });
    },
  );
}
