import { AnalyticsChoice, AnalyticsHit, AnalyticsStatus, Saved } from "@toys/shared";
import type { Db } from "@toys/store";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth.js";

export function registerAnalytics(app: FastifyInstance, db: Db) {
  const opts = { preHandler: requireAuth, logLevel: "silent" as const };
  app.get("/me/analytics", opts, async (req) => {
    const { rows } = await db.execute(
      sql`SELECT enabled FROM analytics_consent WHERE customer_id=${req.customer?.customerId}`,
    );
    return AnalyticsStatus.parse(rows[0] ?? { enabled: null });
  });
  app.post("/me/analytics", opts, async (req, reply) => {
    const data = AnalyticsChoice.safeParse(req.body);
    if (!data.success) return reply.code(400).send({ code: "invalid_choice" });
    await db.execute(sql`INSERT INTO analytics_consent(customer_id,enabled) VALUES(${req.customer?.customerId},${data.data.enabled})
    ON CONFLICT(customer_id) DO UPDATE SET enabled=excluded.enabled,changed_at=now()`);
    return data.data;
  });
  app.post(
    "/analytics/event",
    { ...opts, config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const hit = AnalyticsHit.safeParse(req.body);
      if (!hit.success) return reply.code(400).send({ code: "invalid_event" });
      const result = await db.execute(sql`
    WITH allowed AS (SELECT 1 FROM analytics_consent WHERE customer_id=${req.customer?.customerId} AND enabled FOR SHARE)
    INSERT INTO analytics_daily(day,event,hits)
    SELECT (now() AT TIME ZONE 'UTC')::date,${hit.data.event},1 FROM allowed
    ON CONFLICT(day,event) DO UPDATE SET hits=analytics_daily.hits+1 RETURNING hits`);
      return Saved.parse({ saved: result.rows.length > 0 });
    },
  );
}
