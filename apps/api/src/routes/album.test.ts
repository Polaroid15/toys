import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Album, Cheer, DEFAULT_ROUND_CONFIG, Party } from "@toys/shared";
import { createDb, credit, forceFinishRound, getBalance } from "@toys/store";
import { sql } from "drizzle-orm";
import Fastify from "fastify";
import { expect, it, vi } from "vitest";
import { issueToken } from "../auth.js";
import { registerAlbum } from "./album.js";
import { registerAnalytics } from "./analytics.js";
import { registerDailyRoutes } from "./daily.js";
import { registerGameRoutes } from "./games.js";
import { registerQuestRoutes } from "./quests.js";
import { registerSecondChanceRoutes } from "./secondChance.js";

vi.mock("ioredis", () => ({
  default: class {
    async publish() {
      return 0;
    }
  },
}));
it("rejects malformed invitations and arbitrary chat", () => {
  expect(Party.safeParse({ slug: "animals", code: "0123456789AB" }).success).toBe(true);
  expect(Party.safeParse({ slug: "animals", code: "123" }).success).toBe(false);
  expect(Cheer.safeParse("<script>").success).toBe(false);
});

it.runIf(process.env.TEST_DATABASE_URL)(
  "spectator profile, isolation and reconnect",
  async () => {
    const handle = createDb(process.env.TEST_DATABASE_URL as string);
    const schema = "check_" + randomUUID().replaceAll("-", "");
    try {
      await handle.db
        .transaction(async (tx) => {
          await tx.execute(sql.raw("CREATE SCHEMA " + schema));
          await tx.execute(sql.raw("SET LOCAL search_path TO " + schema));
          const dir = new URL("../../../../packages/store/drizzle/", import.meta.url);
          for (const file of readdirSync(dir)
            .filter((f) => f.endsWith(".sql"))
            .sort()) {
            await tx.execute(sql.raw(readFileSync(new URL(file, dir), "utf8")));
          }
          const a = randomUUID(),
            b = randomUUID();
          await tx.execute(sql`INSERT INTO customer(id,telegram_user_id) VALUES (${a},1),(${b},2)`);
          await tx.execute(
            sql.raw(`
      INSERT INTO game(id,slug,title,theme) VALUES('aa','aa','A','{"assets":{"background":"/bg.svg"}}');
      INSERT INTO toy(game_id,title,image_url) VALUES('aa','T','/t.svg'),('aa','U','/u.svg');
      INSERT INTO "round"(game_id,state,choice_end_time,iterations_count,config,finished_at)
        VALUES('aa','finished',now(),10,'{}',now()),('aa','running',now(),10,'{}',null);
      INSERT INTO round_toy(round_id,toy_id,order_number,is_win,points) VALUES(1,1,1,true,32),(1,2,2,false,12);
    `),
          );
          const app = Fastify();
          registerAlbum(app, tx);
          registerQuestRoutes(app, tx);
          registerDailyRoutes(app, tx);
          registerAnalytics(app, tx);
          registerSecondChanceRoutes(app, tx);
          registerGameRoutes(app, tx);
          const burst = await Promise.all(
            Array.from({ length: 50 }, () => app.inject({ url: "/games" })),
          );
          expect(burst[0]?.json().games?.[0].theme).toMatchObject({
            assets: { background: "/bg.svg" },
            palette: { brand: expect.any(String) },
            texts: {},
          });
          for (const res of burst)
            expect(res.json().games?.[0].previewToys, res.body).toEqual(["/t.svg", "/u.svg"]);
          const auth = async (id: string) => ({
            authorization:
              "Bearer " +
              (await issueToken({
                customerId: id,
                telegramUserId: 1n,
                username: null,
                isAdmin: false,
              })),
          });
          const headers = await auth(a);
          const url = "/me/album";
          const post = async (path: string, payload: Record<string, number | string>) =>
            (await app.inject({ method: "POST", url: path, headers, payload })).json();
          const event = "/analytics/event";
          const toggle = (enabled: boolean) =>
            app.inject({ method: "POST", url: "/me/analytics", headers, payload: { enabled } });
          expect(await post(event, { event: "finish" })).toEqual({ saved: false });
          expect((await toggle(true)).statusCode).toBe(200);
          expect(await post(event, { event: "finish", id: "forbidden" })).toEqual({
            code: "invalid_event",
          });
          expect(await post(event, { event: "finish" })).toEqual({ saved: true });
          expect(
            (await app.inject({ url: "/me/analytics", headers: await auth(b) })).json(),
          ).toEqual({ enabled: null });
          expect((await toggle(false)).statusCode).toBe(200);
          expect(await post(event, { event: "finish" })).toEqual({ saved: false });
          expect((await tx.execute(sql`SELECT hits::int FROM analytics_daily`)).rows).toEqual([
            { hits: 1 },
          ]);
          expect((await app.inject({ url })).statusCode).toBe(401);
          expect(await post(url, { roundId: 2 })).toEqual({ saved: false });
          expect(await post(url, { roundId: 1 })).toEqual({ saved: true });
          expect(await post(url, { roundId: 1 })).toEqual({ saved: false });
          expect(await post("/me/favorite", { toyId: 2 })).toEqual({ saved: false });
          expect(await post("/me/favorite", { toyId: 1 })).toEqual({ saved: true });
          expect(Album.parse((await app.inject({ url, headers })).json())[0]).toMatchObject({
            best: 32,
            finishes: 1,
            favorite: true,
          });
          expect(
            Album.parse((await app.inject({ url, headers: await auth(b) })).json())[0]?.finishes,
          ).toBe(0);
          expect((await app.inject({ url: "/me/support/2", headers })).json()).toEqual([]);
          await credit(tx, a, 100, "Gift");
          await tx.execute(
            sql`UPDATE "round" SET config=${JSON.stringify(DEFAULT_ROUND_CONFIG)}::jsonb, state='choosing', choice_end_time=now()+interval '1 minute' WHERE id=2`,
          );
          await tx.execute(
            sql`INSERT INTO round_toy(round_id,toy_id,order_number) VALUES(2,1,1),(2,2,2)`,
          );
          const input = { roundId: 2, toyId: 1, amount: 50, idempotencyKey: randomUUID() };
          const path = "/games/aa/choices";
          await tx.execute(
            sql`UPDATE "round" SET config=config || '{"economyVersion":2}'::jsonb WHERE id=2`,
          );
          expect(
            (
              await app.inject({
                method: "POST",
                url: path,
                headers,
                payload: { ...input, insured: true },
              })
            ).json(),
          ).toMatchObject({ code: "protection_disabled" });
          expect(await getBalance(tx, a)).toBe(100n);
          await tx.execute(sql`UPDATE "round" SET config=config-'economyVersion' WHERE id=2`);
          expect(await post(path, input)).toMatchObject({ balance: 50, duplicate: false });
          expect(await post(path, input)).toMatchObject({ balance: 50, duplicate: true });
          expect(
            await post(path, { ...input, idempotencyKey: randomUUID(), toyId: 2 }),
          ).toMatchObject({ code: "choice_toy_locked" });
          expect((await app.inject({ url: "/me/support/2", headers })).json()).toEqual([
            { toyId: 1, amount: 50, credited: null },
          ]);
          expect(
            (await app.inject({ url: "/me/support/2", headers: await auth(b) })).json(),
          ).toEqual([]);
          expect(await forceFinishRound(tx, 2)).toMatchObject({ refunded: 1 });
          expect(await forceFinishRound(tx, 2)).toMatchObject({ wasFinished: true });
          expect(await getBalance(tx, a)).toBe(100n);
          const claim = () => post("/second-chance/claim", { roundId: 2 });
          expect(await claim()).toMatchObject({ code: "not_eligible" });
          await tx.execute(sql`UPDATE choice SET is_win=true,award_amount=45 WHERE round_id=2`);
          expect(await claim()).toMatchObject({ code: "not_eligible" });
          await tx.execute(
            sql`UPDATE choice SET is_win=false,award_amount=0,insured=true WHERE round_id=2`,
          );
          expect(await claim()).toMatchObject({ code: "insured_choice" });
          await tx.execute(sql`UPDATE choice SET insured=false WHERE round_id=2`);
          await tx.execute(
            sql`UPDATE "round" SET config=config || '{"economyVersion":2}'::jsonb WHERE id=2`,
          );
          expect(await claim()).toMatchObject({ code: "automatic_return" });
          await tx.execute(sql`UPDATE "round" SET config=config-'economyVersion' WHERE id=2`);
          expect(await claim()).toMatchObject({ amount: 25 });
          expect(await claim()).toMatchObject({ code: "already_claimed" });
          const report = await tx.execute(
            sql.raw(
              readFileSync(new URL("../../../../deploy/engagement.sql", import.meta.url), "utf8"),
            ),
          );
          expect(report.rows).toHaveLength(30);
          await tx.execute(
            sql`INSERT INTO customer_daily_reward(customer_id,claimed_day,streak,amount) VALUES(${a},(now() AT TIME ZONE 'UTC')::date-2,3,1)`,
          );
          expect(await post("/streak/revive", {})).toMatchObject({ streak: 4, balance: 122 });
          expect(await post("/streak/revive", {})).toMatchObject({ code: "revive_not_needed" });
          expect(await post("/daily-rewards/claim", {})).toMatchObject({ amount: 2, streak: 5 });
          expect((await app.inject({ url: "/daily-rewards", headers })).json()).toMatchObject({
            streak: 5,
            nextAmount: 3,
          });
          await tx.execute(
            sql`INSERT INTO game(id,slug,title,config) VALUES('neuralogo','neuralogo','Нейронки','{"toysPerRound":5}')`,
          );
          const migration = sql.raw(readFileSync(new URL("0015_neural_deck.sql", dir), "utf8"));
          await tx.execute(migration);
          await tx.execute(migration);
          expect(
            (
              await tx.execute(
                sql`SELECT config->>'toysPerRound' AS size FROM game JOIN toy ON toy.game_id=game.id WHERE game.slug='neuralogo'`,
              )
            ).rows,
          ).toEqual([{ size: "6" }]);
          await tx.execute(
            sql.raw(`
          INSERT INTO toy(game_id,title,image_url) VALUES('neuralogo','Claude','/claude.svg');
          INSERT INTO "round"(game_id,state,choice_end_time,iterations_count,config,finished_at)
          VALUES('neuralogo','finished',now(),10,'{}',now()),('neuralogo','finished',now(),10,'{"neuralDeck":1}',now());
          INSERT INTO round_toy(round_id,toy_id,order_number,is_win,points) VALUES(3,3,1,false,25),(3,4,2,true,32),(4,3,1,false,12),(4,4,2,true,20);
          `),
          );
          expect(await post(url, { roundId: 3 })).toEqual({ saved: true });
          expect(await post("/me/favorite", { toyId: 3 })).toEqual({ saved: false });
          expect(await post(url, { roundId: 4 })).toEqual({ saved: true });
          expect(await post("/me/favorite", { toyId: 3 })).toEqual({ saved: true });
          const cards = Album.parse((await app.inject({ url, headers })).json());
          expect(cards.find((t) => t.id === 3)).toMatchObject({
            appearances: 1,
            finishes: 0,
            best: 12,
            favorite: true,
          });
          expect(cards.find((t) => t.id === 4)).toMatchObject({ appearances: 2, finishes: 2 });
          expect(
            Album.parse((await app.inject({ url, headers: await auth(b) })).json()).every(
              (t) => !t.appearances,
            ),
          ).toBe(true);
          await tx.execute(sql`UPDATE "round" SET config='{"collection":1}' WHERE id=1`);
          expect(await post("/me/favorite", { toyId: 2 })).toEqual({ saved: true });
          expect(
            Album.parse((await app.inject({ url, headers })).json()).find((t) => t.id === 2),
          ).toMatchObject({ appearances: 1, finishes: 0, favorite: true });
          const olymp = sql.raw(
            readFileSync(new URL("../../../../deploy/olymp.sql", import.meta.url), "utf8"),
          );
          await tx.execute(olymp);
          await tx.execute(sql.raw(readFileSync(new URL("0016_card_series.sql", dir), "utf8")));
          const olympCards = Album.parse((await app.inject({ url, headers })).json()).filter(
            (t) => t.slug === "olymp",
          );
          expect(olympCards.map((t) => t.raceRate)).toEqual([84, 84, 84, 84, 84, 30, 30, 15, 5]);
          await app.close();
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
