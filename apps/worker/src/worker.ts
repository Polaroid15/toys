import { Client, WorkflowExecutionAlreadyStartedError } from "@temporalio/client";
import { NativeConnection, Worker } from "@temporalio/worker";
import { createDb, games } from "@toys/store";
import { eq } from "drizzle-orm";
import {
  activateEvent,
  botWave,
  deactivateEvent,
  forceFinishRound,
  greet,
  roundFinalize,
  roundInit,
  roundIteration,
  seasonalDelays,
} from "./activities.js";

const TASK_QUEUE = "toys-main";

async function run(): Promise<void> {
  const dbUrl = process.env.DATABASE_URL ?? "postgres://toys:toys@localhost:5432/toys";
  const address = process.env.TEMPORAL_ADDRESS ?? "localhost:7233";

  const connection = await NativeConnection.connect({ address });

  const worker = await Worker.create({
    connection,
    taskQueue: TASK_QUEUE,
    workflowsPath: `${import.meta.dirname}/workflows/index.ts`,
    activities: {
      greet,
      roundInit,
      roundIteration,
      roundFinalize,
      botWave,
      forceFinishRound,
      seasonalDelays,
      activateEvent,
      deactivateEvent,
    },
  });

  await ensureGameLoops(address, dbUrl);
  await ensureSeasonalWorkflows(address, dbUrl);

  await worker.run();
  await connection.close();
}

/** Поднимает gameLoopWorkflow для каждого активного варианта (идемпотентно). */
async function ensureGameLoops(address: string, dbUrl: string): Promise<void> {
  const client = new Client({ connection: await NativeConnection.connect({ address }) });
  const { db, pool } = createDb(dbUrl);
  try {
    const active = await db
      .select({ id: games.id, slug: games.slug })
      .from(games)
      .where(eq(games.isActive, true));
    for (const game of active) {
      const workflowId = `game-loop-${game.slug}`;
      try {
        await client.workflow.start("gameLoopWorkflow", {
          workflowId,
          args: [game.id],
          taskQueue: TASK_QUEUE,
        });
        console.log(`game loop started: ${workflowId}`);
      } catch (err) {
        if (err instanceof WorkflowExecutionAlreadyStartedError) {
          console.log(`game loop already running: ${workflowId}`);
        } else {
          throw err;
        }
      }
    }
  } finally {
    await pool.end();
  }
}

/** Поднимает seasonalEventWorkflow для каждого будущего/активного ивента. */
async function ensureSeasonalWorkflows(address: string, dbUrl: string): Promise<void> {
  const client = new Client({ connection: await NativeConnection.connect({ address }) });
  const { createDb, seasonalEvents } = await import("@toys/store");
  const { db, pool } = createDb(dbUrl);
  try {
    const now = new Date();
    const events = await db.select().from(seasonalEvents);
    for (const ev of events) {
      if (ev.endsAt <= now) {
        continue; // окно прошло
      }
      const workflowId = `seasonal-${ev.code}`;
      try {
        await client.workflow.start("seasonalEventWorkflow", {
          workflowId,
          args: [
            { code: ev.code, startsAtMs: ev.startsAt.getTime(), endsAtMs: ev.endsAt.getTime() },
          ],
          taskQueue: TASK_QUEUE,
        });
        console.log(`seasonal workflow started: ${workflowId}`);
      } catch (err) {
        if (err instanceof WorkflowExecutionAlreadyStartedError) {
          console.log(`seasonal workflow already running: ${workflowId}`);
        } else {
          throw err;
        }
      }
    }
  } finally {
    await pool.end();
  }
}

run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
