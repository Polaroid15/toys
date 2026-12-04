import type { Db } from "@toys/store";
import { choices, customers, featureFlags } from "@toys/store";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";

const BonusSchema = z.object({ bonus: z.number().int().positive().catch(200) });

export function registerReferralRoutes(app: FastifyInstance, db: Db): void {
  app.get("/referrals", { preHandler: requireAuth }, async (req) => {
    const customerId = req.customer?.customerId as string;
    const me = (
      await db
        .select({ code: customers.referralCode })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1)
    )[0];

    const invited = await db
      .select({ username: customers.username, id: customers.id })
      .from(customers)
      .where(eq(customers.referredBy, customerId))
      .orderBy(customers.createdAt);

    const bonusFlag = (
      await db.select().from(featureFlags).where(eq(featureFlags.code, "referral")).limit(1)
    )[0];
    const bonus = BonusSchema.parse((bonusFlag?.payload as object | undefined) ?? {}).bonus;

    const invitedView = await Promise.all(
      invited.map(async (i) => ({
        username: i.username,
        firstGameDone:
          (
            await db
              .select({ id: choices.id })
              .from(choices)
              .where(eq(choices.customerId, i.id))
              .limit(1)
          ).length > 0,
      })),
    );

    return {
      code: me?.code ?? null,
      bonus,
      invited: invitedView,
      activatedCount: invitedView.filter((i) => i.firstGameDone).length,
    };
  });
}
