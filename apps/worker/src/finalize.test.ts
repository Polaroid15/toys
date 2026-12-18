import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DEFAULT_ROUND_CONFIG } from "@toys/shared";
import { createDb, credit, debit, forceFinishRound, getBalance } from "@toys/store";
import { sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { roundActivities } from "./activities-impl.js";

vi.mock("@temporalio/activity", () => ({
  Context: {
    current: () => ({
      info: { workflowExecution: { workflowId: "test" } },
      log: { warn: vi.fn(), info: vi.fn() },
    }),
  },
}));

it.runIf(process.env.TEST_DATABASE_URL)(
  "settles exactly once across retries and a late force finish",
  async () => {
    const handle = createDb(process.env.TEST_DATABASE_URL as string);
    const schema = `verify_${randomUUID().replaceAll("-", "")}`;
    try {
      await handle.db
        .transaction(async (tx) => {
          await tx.execute(sql.raw(`CREATE SCHEMA ${schema}`));
          await tx.execute(sql.raw(`SET LOCAL search_path TO ${schema}`));
          const dir = new URL("../../../packages/store/drizzle/", import.meta.url);
          for (const file of readdirSync(dir)
            .filter((f) => f.endsWith(".sql"))
            .sort()) {
            await tx.execute(sql.raw(readFileSync(new URL(file, dir), "utf8")));
          }
          const customer = randomUUID(),
            platform = process.env.PLATFORM_CUSTOMER_ID ?? "00000000-0000-0000-0000-000000000001";
          await tx.execute(
            sql`INSERT INTO customer(id,telegram_user_id) VALUES (${customer},1),(${platform},2)`,
          );
          await credit(tx, customer, 100, "Gift");
          await debit(tx, customer, 100, "Choice");
          await tx.execute(sql`INSERT INTO game(id,slug,title) VALUES('aa','aa','A')`);
          await tx.execute(sql`INSERT INTO toy(game_id,title,image_url) VALUES('aa','A','/a.svg')`);
          await tx.execute(
            sql`INSERT INTO "round"(game_id,state,choice_end_time,iterations_count,config) VALUES('aa','running',now(),10,${JSON.stringify(DEFAULT_ROUND_CONFIG)}::jsonb)`,
          );
          await tx.execute(
            sql`INSERT INTO round_toy(round_id,toy_id,order_number,points,total_choice) VALUES(1,1,1,42,100)`,
          );
          await tx.execute(
            sql`INSERT INTO choice(customer_id,game_id,round_id,toy_id,amount,idempotency_key) VALUES(${customer},'aa',1,1,100,gen_random_uuid())`,
          );
          const publish = vi.fn(async (_event: unknown) => {});
          const activities = roundActivities(tx, publish);
          expect(await activities.roundFinalize(1)).toEqual({ winnerToyId: 1 });
          expect(await activities.roundFinalize(1)).toEqual({ winnerToyId: null });
          expect(await forceFinishRound(tx, 1)).toEqual({ refunded: 0, wasFinished: true });
          expect(await getBalance(tx, customer)).toBe(95n);
          expect(await getBalance(tx, platform)).toBe(5n);
          expect(publish).toHaveBeenCalledTimes(2);
          await tx.execute(
            sql`INSERT INTO bot_settings(game_id,enabled,bots_count,amount_min,amount_max) VALUES('aa',true,3,10,10)`,
          );
          await tx.execute(
            sql`INSERT INTO "round"(game_id,state,choice_end_time,iterations_count,config) VALUES('aa','choosing',now()+interval '1 minute',10,${JSON.stringify(DEFAULT_ROUND_CONFIG)}::jsonb)`,
          );
          await tx.execute(sql`INSERT INTO round_toy(round_id,toy_id,order_number) VALUES(2,1,1)`);
          expect(await activities.botWave(2, 1, 1)).toEqual({ placed: 3 });
          expect(await activities.botWave(2, 1, 1)).toEqual({ placed: 0 });
          expect(publish).toHaveBeenLastCalledWith(
            expect.objectContaining({
              round: expect.objectContaining({
                botCount: 3,
                toys: [expect.objectContaining({ usersCount: 3, totalChoice: 30 })],
              }),
            }),
          );
          await tx.execute(sql`INSERT INTO toy(game_id,title,image_url) VALUES('aa','B','/b.svg')`);
          await tx.execute(sql`UPDATE game SET config='{"goldenChanceBps":0}' WHERE id='aa'`);
          const next = await activities.roundInit("aa");
          expect(next.config).toMatchObject({ economyVersion: 2, rtpBps: 9500 });
          expect(await activities.botWave(next.roundId, 1, 1)).toEqual({ placed: 0 });
          await tx.execute(sql`UPDATE round_toy SET points=42 WHERE round_id=3 AND toy_id=1`);
          for (const amount of [20, 30]) {
            await debit(tx, customer, amount, "Choice", { sourceType: "choice" });
            await tx.execute(
              sql`INSERT INTO choice(customer_id,game_id,round_id,toy_id,amount,idempotency_key) VALUES(${customer},'aa',3,1,${amount},gen_random_uuid())`,
            );
          }
          await tx.execute(sql`UPDATE "round" SET state='running' WHERE id=3`);
          expect(await activities.roundFinalize(3)).toEqual({ winnerToyId: 1 });
          expect(await getBalance(tx, customer)).toBe(92n);
          expect(
            (
              await tx.execute(
                sql`SELECT points FROM points_entry WHERE round_id=3 AND reason='participation'`,
              )
            ).rows,
          ).toEqual([{ points: 10 }]);
          // Сдвигаем только границу отчёта, журнал остаётся неизменным.
          const migration = readFileSync(new URL("0013_alpha.sql", dir), "utf8");
          const tomorrow = migration
            .slice(migration.indexOf("CREATE VIEW alpha_flow"))
            .replace("CREATE VIEW alpha_flow", "CREATE VIEW projected")
            .replace("::date AS today", "::date+1 AS today");
          await tx.execute(sql.raw(tomorrow));
          expect(
            (
              await tx.execute(
                sql`SELECT volume::int,net::int,eligible::int,fees::int,gifts::int,refunds::int FROM projected`,
              )
            ).rows,
          ).toEqual([{ volume: 50, net: 92, eligible: 50, fees: 3, gifts: 100, refunds: 32 }]);
          const report = readFileSync(
            new URL("../../../deploy/economy.sql", import.meta.url),
            "utf8",
          );
          expect((await tx.execute(sql.raw(report))).rows[0]).toMatchObject({
            deficit_pct: null,
            current_bps: 500,
          });
          const other = randomUUID();
          await tx.execute(sql`INSERT INTO customer(id,telegram_user_id) VALUES (${other},99)`);
          await credit(tx, other, 60, "Gift");
          await debit(tx, other, 60, "Choice", { sourceType: "choice" });
          await debit(tx, customer, 50, "Choice", { sourceType: "choice" });
          await tx.execute(
            sql`INSERT INTO "round"(game_id,state,choice_end_time,iterations_count,config) VALUES('aa','running',now(),10,${JSON.stringify(DEFAULT_ROUND_CONFIG)}::jsonb)`,
          );
          await tx.execute(
            sql`INSERT INTO round_toy(round_id,toy_id,order_number,points,total_choice) VALUES(4,1,1,40,50),(4,2,2,20,50)`,
          );
          await tx.execute(
            sql`INSERT INTO choice(customer_id,game_id,round_id,toy_id,amount,insured,idempotency_key) VALUES(${customer},'aa',4,1,50,false,gen_random_uuid()),(${other},'aa',4,2,50,true,gen_random_uuid())`,
          );
          await activities.roundFinalize(4);
          await activities.roundFinalize(4);
          expect(await getBalance(tx, other)).toBe(25n);
          const olymp = sql.raw(
            readFileSync(new URL("../../../deploy/olymp.sql", import.meta.url), "utf8"),
          );
          await tx.execute(olymp);
          await tx.execute(olymp);
          const series = sql.raw(
            readFileSync(
              new URL("../../../packages/store/drizzle/0016_card_series.sql", import.meta.url),
              "utf8",
            ),
          );
          await tx.execute(series);
          await tx.execute(series);
          expect(
            (
              await tx.execute(
                sql`SELECT count(distinct card_number)::int AS total FROM toy WHERE game_id='olymp'`,
              )
            ).rows,
          ).toEqual([{ total: 9 }]);
          const climb = await activities.roundInit("olymp");
          expect(climb.config).toMatchObject({
            collection: 1,
            winnerMode: "olymp",
            iterationMs: 750,
            choiceWindowSec: 12,
          });
          await tx.execute(sql`UPDATE round_toy SET points=100 WHERE round_id=${climb.roundId}`);
          await tx.execute(sql`UPDATE "round" SET state='running' WHERE id=${climb.roundId}`);
          await activities.roundFinalize(climb.roundId);
          const result = await tx.execute(
            sql`SELECT count(*)::int AS racers, array_agg(order_number) FILTER(WHERE is_win) AS leaders FROM round_toy WHERE round_id=${climb.roundId}`,
          );
          expect(result.rows).toEqual([{ racers: 5, leaders: [1] }]);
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
