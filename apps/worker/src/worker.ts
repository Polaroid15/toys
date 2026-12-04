import { NativeConnection, Worker } from "@temporalio/worker";
import { greet } from "./activities.js";

const address = process.env.TEMPORAL_ADDRESS ?? "localhost:7233";

async function run(): Promise<void> {
  const connection = await NativeConnection.connect({ address });
  const worker = await Worker.create({
    connection,
    taskQueue: "toys-main",
    workflowsPath: `${import.meta.dirname}/workflows/index.ts`,
    activities: { greet },
  });
  await worker.run();
  await connection.close();
}

run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
