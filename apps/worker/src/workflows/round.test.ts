import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roundWorkflow } from "./round.js";

describe("roundWorkflow (time-skipping)", () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await TestWorkflowEnvironment.createTimeSkipping();
  });

  afterAll(async () => {
    await testEnv.teardown();
  });

  it.each([true, false])("выбор, три этапа и финиш, аркада %s", async (arcade) => {
    const { client, nativeConnection } = testEnv;

    const calls: string[] = [];
    const mockPoints = new Map<number, number>([
      [1, 0],
      [2, 0],
      [3, 0],
    ]);

    const activities = {
      greet: async () => "unused",
      botWave: async (roundId: number, waveIndex: number) => {
        calls.push(`wave:${roundId}:${waveIndex}`);
      },
      roundInit: async (gameId: string) => {
        calls.push(`init:${gameId}`);
        return {
          roundId: 42,
          choiceWindowMs: 60_000,
          config: {
            economyVersion: arcade ? 2 : undefined,
            minBet: 10,
            maxBet: 10000,
            rtpBps: 9500,
            bettingWindowSec: 60,
            gapBetweenRoundsSec: 5,
            iterationsCount: 3,
            iterationMs: 2_000,
            maxStepPerIteration: 100,
            pointsRule: { participationPoints: 10, winPointsPerAward: 1 },
          },
        };
      },
      roundIteration: async (roundId: number, iterationIndex: number) => {
        calls.push(`iter:${roundId}:${iterationIndex}`);
        mockPoints.set(iterationIndex + 1, (mockPoints.get(iterationIndex + 1) ?? 0) + 50);
      },
      roundFinalize: async (roundId: number) => {
        calls.push(`finalize:${roundId}`);
        return { winnerToyId: 2 };
      },
    };

    const worker = await Worker.create({
      connection: nativeConnection,
      taskQueue: "test-round",
      workflowsPath: `${import.meta.dirname}/round.ts`,
      activities,
    });

    const result = await worker.runUntil(
      client.workflow.execute(roundWorkflow, {
        taskQueue: "test-round",
        workflowId: `round-test-${arcade}`,
        args: ["fruits"],
      }),
    );

    expect(result.winnerToyId).toBe(2);
    expect(calls).toEqual([
      "init:fruits",
      ...(arcade ? [] : ["wave:42:1", "wave:42:2", "wave:42:3", "wave:42:4"]),
      "iter:42:0",
      "iter:42:1",
      "iter:42:2",
      "finalize:42",
    ]);
  });
});
