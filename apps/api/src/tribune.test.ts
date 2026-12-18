import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createDb } from "@toys/store";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { identity, pick, stats, watched } from "./tribune.js";

it.runIf(process.env.TEST_DATABASE_URL)(
  "validates free picks, counts each shared finish and award once",
  async () => {
    const handle = createDb(process.env.TEST_DATABASE_URL as string);
    const schema = "tribune_" + randomUUID().replaceAll("-", "");
    try {
      await handle.db
        .transaction(async (tx) => {
          await tx.execute(sql.raw("CREATE SCHEMA " + schema));
          await tx.execute(sql.raw("SET LOCAL search_path TO " + schema));
          const dir = new URL("../../../packages/store/drizzle/", import.meta.url);
          for (const file of readdirSync(dir)
            .filter((f) => f.endsWith(".sql"))
            .sort()) {
            await tx.execute(sql.raw(readFileSync(new URL(file, dir), "utf8")));
          }
          const a = randomUUID(),
            b = randomUUID(),
            code = "123456789DEF";
          const member = (id: string) => ({
            ...identity(code, id),
            slug: "aa",
            code,
            joined: Date.now() - 10000,
          });
          const x = member(a),
            y = member(b);
          expect(x.alias).not.toEqual(identity("123456789ABC", a).alias);
          await tx.execute(sql`INSERT INTO customer(id,telegram_user_id) VALUES (${a},1),(${b},2)`);
          await tx.execute(
            sql.raw(`
 INSERT INTO game(id,slug,title) VALUES('aa','aa','Test');
 INSERT INTO toy(game_id,title,image_url) VALUES('aa','A','/a'),('aa','B','/b');
 INSERT INTO "round"(game_id,state,choice_end_time,iterations_count,config) VALUES('aa','choosing',now()+interval '1 minute',10,'{}');
 INSERT INTO round_toy(round_id,toy_id,order_number) VALUES(1,1,1),(1,2,2);
 `),
          );
          expect(await pick(tx, { ...x, slug: "bb" }, 1, 1)).toBe(false);
          expect(await pick(tx, x, 1, 9)).toBe(false);
          expect(await pick(tx, x, 1, 1)).toBe(true);
          expect(await pick(tx, x, 1, 2)).toBe(false);
          expect(await stats(tx, x.room, x.slug)).toMatchObject({
            picks: [{ alias: x.alias, roundId: 1, toyId: 1 }],
            finishes: 0,
          });
          await tx.execute(sql`UPDATE "round" SET state='finished', finished_at=clock_timestamp()`);
          await tx.execute(sql`UPDATE round_toy SET is_win=(toy_id=1)`);
          expect(await pick(tx, y, 1, 1)).toBe(false);
          expect(await watched(tx, x, a, 1)).toBe(false);
          await tx.execute(
            sql`INSERT INTO spectator_finish(customer_id,round_id) VALUES(${a},1),(${b},1)`,
          );
          expect(await watched(tx, x, a, 1)).toBe(true);
          expect(await watched(tx, x, a, 1)).toBe(false);
          expect(await stats(tx, x.room, x.slug)).toMatchObject({ finishes: 0, standings: [] });
          expect(await watched(tx, { ...y, joined: Date.now() + 10000 }, b, 1)).toBe(false);
          expect(await watched(tx, y, b, 1)).toBe(true);
          expect(await stats(tx, x.room, "another")).toMatchObject({
            finishes: 1,
            standings: [
              { alias: x.alias, score: 1 },
              { alias: y.alias, score: 0 },
            ],
          });
          expect(await stats(tx, "other", x.slug)).toMatchObject({ finishes: 0, standings: [] });
          tx.rollback();
        })
        .catch((e: unknown) => {
          if (!(e instanceof Error && e.message === "Rollback")) throw e;
        });
    } finally {
      await handle.pool.end();
    }
  },
  30000,
);
