import { createHash, createHmac } from "node:crypto";
import type { Party } from "@toys/shared";
import type { Db } from "@toys/store";
import { sql } from "drizzle-orm";
import { env } from "./env.js";

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function identity(code: string, customer: string) {
  const room = digest(code);
  // Псевдоним скрывает даже известный из общего рейтинга ID участника.
  const alias = createHmac("sha256", env.JWT_SECRET)
    .update("tribune:" + room + ":" + customer)
    .digest("hex")
    .slice(0, 16);
  return { room, alias };
}
export type Viewer = Party & ReturnType<typeof identity> & { joined: number };

export async function pick(db: Db, v: Viewer, roundId: number, toyId: number) {
  const result = await db.execute(sql`
 INSERT INTO tribune_round(room,member,round_id,toy_id)
 SELECT ${v.room},${v.alias},r.id,rt.toy_id FROM "round" r
 JOIN game g ON g.id=r.game_id JOIN round_toy rt ON rt.round_id=r.id
 WHERE r.id=${roundId} AND g.slug=${v.slug} AND rt.toy_id=${toyId}
 AND r.state='choosing' AND r.choice_end_time>clock_timestamp()
 ON CONFLICT DO NOTHING RETURNING round_id`);
  return result.rows.length === 1;
}

export async function watched(db: Db, v: Viewer, customer: string, roundId: number) {
  const result = await db.execute(sql`
 INSERT INTO tribune_round(room,member,round_id,watched)
 SELECT ${v.room},${v.alias},r.id,true FROM "round" r JOIN game g ON g.id=r.game_id
 JOIN spectator_finish f ON f.round_id=r.id AND f.customer_id=${customer}
 WHERE r.id=${roundId} AND g.slug=${v.slug} AND r.state='finished'
 AND r.finished_at>=to_timestamp(${v.joined}::double precision/1000)
 AND r.finished_at>=now()-interval '2 minutes'
 ON CONFLICT(room,round_id,member) DO UPDATE SET watched=true WHERE NOT tribune_round.watched
 RETURNING round_id`);
  return result.rows.length === 1;
}

export async function stats(db: Db, room: string, slug: string) {
  const results = await db.execute(sql`
 WITH together AS (
  SELECT round_id FROM tribune_round WHERE room=${room} AND watched
  GROUP BY round_id HAVING count(*)>=2
 ), scores AS (
  SELECT t.member AS alias,count(*) FILTER(WHERE rt.is_win)::int AS score
  FROM tribune_round t JOIN together USING(round_id)
  LEFT JOIN round_toy rt ON rt.round_id=t.round_id AND rt.toy_id=t.toy_id
  WHERE t.room=${room} AND t.watched GROUP BY t.member
  ORDER BY score DESC,alias LIMIT 100
 )
 SELECT (SELECT count(*)::int FROM together) AS finishes,
 COALESCE((SELECT json_agg(scores ORDER BY score DESC,alias) FROM scores),'[]') AS standings,
 COALESCE((SELECT json_agg(json_build_object('alias',t.member,'toyId',t.toy_id,'roundId',r.id))
 FROM tribune_round t JOIN "round" r ON r.id=t.round_id JOIN game g ON g.id=r.game_id
 WHERE t.room=${room} AND g.slug=${slug} AND t.toy_id IS NOT NULL AND r.state IN ('choosing','running')),'[]') AS picks`);
  return results.rows[0];
}
