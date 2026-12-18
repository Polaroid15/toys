import {
  Album,
  DEFAULT_ROUND_CONFIG,
  FavoriteInput,
  FinishInput,
  MySupport,
  RoundConfigSchema,
  raceRates,
  Saved,
} from "@toys/shared";
import type { Db } from "@toys/store";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth.js";

const collectible = sql`(rt.is_win OR r.config->>'collection'='1' OR (r.game_id='neuralogo' AND r.config->>'neuralDeck'='1'))`;
export function registerAlbum(app: FastifyInstance, db: Db) {
  const auth = { preHandler: requireAuth };
  app.get("/me/album", auth, async (req) => {
    const id = req.customer?.customerId;
    const result = await db.execute(sql`
      WITH seen AS (
        SELECT rt.toy_id, count(*) FILTER(WHERE rt.is_win)::int AS finishes,count(*)::int AS appearances, max(rt.points) AS best,
          max(r.finished_at)::text AS last
        FROM spectator_finish f JOIN "round" r ON r.id=f.round_id
        JOIN round_toy rt ON rt.round_id=f.round_id AND ${collectible}
        WHERE f.customer_id=${id} GROUP BY rt.toy_id
      )
      SELECT t.id::int,t.card_number AS "cardNumber",t.is_available AND g.is_active AS active,g.config, t.title,t.image_url AS image,g.slug,g.title AS track,
        coalesce(s.finishes,0) AS finishes,coalesce(s.appearances,0) AS appearances,s.best,s.last, fav.toy_id IS NOT NULL AS favorite
      FROM toy t JOIN game g ON g.id=t.game_id
      LEFT JOIN seen s ON s.toy_id=t.id
      LEFT JOIN favorite_toy fav ON fav.customer_id=${id} AND fav.toy_id=t.id
      WHERE (t.is_available AND g.is_active) OR s.appearances>0 ORDER BY g.slug,t.card_number,t.id`);
    const items = Album.parse(result.rows);
    for (const slug of new Set(items.map((t) => t.slug))) {
      const active = items.filter((t, i) => t.slug === slug && result.rows[i]?.active);
      if (!active.length) continue;
      const config = RoundConfigSchema.safeParse({
        ...DEFAULT_ROUND_CONFIG,
        ...(result.rows.find((row) => row.slug === slug)?.config ?? {}),
      });
      if (!config.success) continue;
      const rates = raceRates(
        slug,
        active.map((t) => ({ cardNumber: t.cardNumber ?? null })),
        config.data.toysPerRound,
      );
      for (const toy of active) {
        toy.raceRate =
          rates?.rates[(toy.cardNumber ?? 0) - 1] ??
          Math.min(100, (config.data.toysPerRound * 100) / active.length);
      }
    }
    return Album.parse(items);
  });
  app.post("/me/album", auth, async (req, reply) => {
    const input = FinishInput.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ code: "invalid_round" });
    const result = await db.execute(sql`
      INSERT INTO spectator_finish(customer_id,round_id)
      SELECT ${req.customer?.customerId}, r.id FROM "round" r
      WHERE r.id=${input.data.roundId} AND state='finished'
        AND finished_at >= now()-interval '2 minutes'
        AND EXISTS(SELECT 1 FROM round_toy WHERE round_id=r.id AND is_win)
      ON CONFLICT DO NOTHING RETURNING round_id`);
    return Saved.parse({ saved: result.rows.length > 0 });
  });
  app.post("/me/favorite", auth, async (req, reply) => {
    const input = FavoriteInput.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ code: "invalid_toy" });
    const result = await db.execute(sql`
      INSERT INTO favorite_toy(customer_id,toy_id)
      SELECT f.customer_id,rt.toy_id FROM spectator_finish f JOIN round_toy rt ON rt.round_id=f.round_id
      JOIN "round" r ON r.id=f.round_id
      WHERE f.customer_id=${req.customer?.customerId} AND rt.toy_id=${input.data.toyId} AND ${collectible} LIMIT 1
      ON CONFLICT(customer_id) DO UPDATE SET toy_id=excluded.toy_id RETURNING toy_id`);
    return Saved.parse({ saved: result.rows.length > 0 });
  });
  app.get("/me/support/:roundId", auth, async (req, reply) => {
    const input = FinishInput.safeParse({
      roundId: Number((req.params as { roundId: string }).roundId),
    });
    if (!input.success) return reply.code(400).send({ code: "invalid_round" });
    return MySupport.parse(
      (
        await db.execute(sql`
      SELECT toy_id::int AS "toyId",sum(amount)::float8 AS amount, sum(award_amount)::float8 AS credited FROM choice
      WHERE round_id=${input.data.roundId} AND customer_id=${req.customer?.customerId} GROUP BY toy_id`)
      ).rows,
    );
  });
}
