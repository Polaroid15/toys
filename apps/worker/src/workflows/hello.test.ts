import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { afterAll, beforeAll, expect, it } from "vitest";
import { helloWorkflow } from "./hello.js";

let testEnv: TestWorkflowEnvironment;

beforeAll(async () => {
  testEnv = await TestWorkflowEnvironment.createTimeSkipping();
});

afterAll(async () => {
  await testEnv.teardown();
});

it("helloWorkflow вызывает activity и возвращает приветствие", async () => {
  const { client, nativeConnection } = testEnv;
  const worker = await Worker.create({
    connection: nativeConnection,
    taskQueue: "test-hello",
    workflowsPath: `${import.meta.dirname}/hello.ts`,
    activities: {
      greet: async (name: string) => `Hello, ${name}!`,
    },
  });

  const result = await worker.runUntil(
    client.workflow.execute(helloWorkflow, {
      taskQueue: "test-hello",
      workflowId: "hello-test-1",
      args: ["Toys"],
    }),
  );

  expect(result).toBe("Hello, Toys!");
});
