import { Client, Connection } from "@temporalio/client";
import { DEFAULT_THEME, type ThemeResponse } from "@toys/shared";
import Fastify from "fastify";
import { z } from "zod";
import { pool } from "./db/client.js";
import { env } from "./env.js";
import { startOtel } from "./otel.js";

await startOtel();

const app = Fastify({
  logger: {
    level: env.NODE_ENV === "production" ? "info" : "debug",
    transport: env.NODE_ENV === "production" ? undefined : { target: "pino-pretty" },
  },
});

let temporal: { client: Client } | null = null;
async function temporalClient(): Promise<Client> {
  if (!temporal) {
    const connection = await Connection.connect({ address: env.TEMPORAL_ADDRESS });
    temporal = { client: new Client({ connection }) };
  }
  return temporal.client;
}

app.get("/health/live", async () => ({ status: "ok" }));

app.get("/health/ready", async () => {
  const checks: Record<string, string> = {};
  let degraded = false;
  try {
    await pool.query("select 1");
    checks.postgres = "ok";
  } catch {
    checks.postgres = "fail";
    degraded = true;
  }
  return { status: degraded ? "degraded" : "ok", checks };
});

app.get("/theme", async () => {
  // Этап 0: дефолтная тема. Сезонный движок подключит activeEvent в Этапе 2.
  const payload: ThemeResponse = { activeEvent: null, theme: DEFAULT_THEME };
  return payload;
});

const HelloBody = z.object({ name: z.string().min(1).max(50) });

app.post("/internal/hello-workflow", async (req, reply) => {
  const parsed = HelloBody.safeParse(req.body);
  if (!parsed.success) {
    return reply.code(400).send({ code: "invalid_request", message: "name is required" });
  }
  const client = await temporalClient();
  const handle = await client.workflow.start("helloWorkflow", {
    args: [parsed.data.name],
    taskQueue: "toys-main",
    workflowId: `hello-${Date.now()}`,
  });
  const result = await handle.result();
  return { result };
});

const shutdown = async () => {
  await app.close();
  await pool.end();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: env.PORT, host: "0.0.0.0" });
app.log.info(`api started on :${env.PORT}`);
