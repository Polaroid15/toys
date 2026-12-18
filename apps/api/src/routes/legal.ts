import { customers, type Db } from "@toys/store";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";

export const TERMS_VERSION = "1.1";

/** Акцепт пользовательского соглашения (docs/legal/terms-ru.md). */
export function registerLegalRoutes(app: FastifyInstance, db: Db): void {
  app.get("/legal/status", { preHandler: requireAuth }, async (req) => {
    const customerId = req.customer?.customerId as string;
    const rows = await db
      .select({ acceptedAt: customers.termsAcceptedAt, version: customers.termsVersion })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    return {
      version: TERMS_VERSION,
      needAccept: rows[0]?.acceptedAt == null || rows[0]?.version !== TERMS_VERSION,
    };
  });

  app.post(
    "/legal/accept",
    { preHandler: requireAuth, config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const customerId = req.customer?.customerId as string;
      const parsed = z.object({ version: z.string().max(20) }).safeParse(req.body);
      if (!parsed.success || parsed.data.version !== TERMS_VERSION) {
        return reply
          .code(400)
          .send({ code: "invalid_version", message: `ожидается версия ${TERMS_VERSION}` });
      }
      await db
        .update(customers)
        .set({ termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION })
        .where(eq(customers.id, customerId));
      return { ok: true, version: TERMS_VERSION };
    },
  );
}
