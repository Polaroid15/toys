import { existsSync } from "node:fs";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { Client, Connection } from "@temporalio/client";
import type { ThemeResponse } from "@toys/shared";
import { createDb } from "@toys/store";
import Fastify from "fastify";
import { env } from "./env.js";
import { startOtel } from "./otel.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerBotRoutes } from "./bot.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerGameRoutes } from "./routes/games.js";
import { registerDailyRoutes } from "./routes/daily.js";
import { registerSecondChanceRoutes } from "./routes/secondChance.js";
import { registerReferralRoutes } from "./routes/referrals.js";
import { registerLeaderboardRoutes } from "./routes/leaderboard.js";
import { registerMeRoutes } from "./routes/me.js";
import { registerSeasonalRoutes } from "./routes/seasonal.js";
import { setupSockets } from "./socket.js";
import { invalidateThemeCache, resolveTheme } from "./theme.js";

await startOtel();

const app = Fastify({
  logger: {
    level: env.NODE_ENV === "production" ? "info" : "debug",
    transport: env.NODE_ENV === "production" ? undefined : { target: "pino-pretty" },
  },
});

const { db, pool } = createDb(env.DATABASE_URL);

// Контент (SVG-маскоты вариантов): <repo>/content
const contentDir = resolveContentDir();
if (existsSync(contentDir)) {
  await app.register(fastifyStatic, {
    root: contentDir,
    prefix: "/content/",
    decorateReply: false,
    maxAge: "1h",
  });
} else {
  app.log.warn(`content dir not found: ${contentDir}`);
}

function resolveContentDir(): string {
  if (process.env.CONTENT_DIR) {
    return process.env.CONTENT_DIR;
  }
  const fromApps = resolve(process.cwd(), "../../content");
  if (existsSync(fromApps)) {
    return fromApps;
  }
  return resolve(process.cwd(), "content");
}

registerAuthRoutes(app, db);
registerMeRoutes(app, db);
registerGameRoutes(app, db);
registerLeaderboardRoutes(app, db);
registerBotRoutes(app, db, temporal);
registerAdminRoutes(app, db, temporal);
registerSeasonalRoutes(app, db);
registerDailyRoutes(app, db);
registerSecondChanceRoutes(app, db);
registerReferralRoutes(app, db);

app.get("/theme", async (): Promise<ThemeResponse> => {
  const resolved = await resolveTheme(db);
  return { activeEvent: resolved.activeEvent?.code ?? null, theme: resolved.theme };
});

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

// Temporal-клиент для админ-операций (start/stop game loop) — Этап 1/D
export async function temporal(): Promise<Client> {
  const connection = await Connection.connect({ address: env.TEMPORAL_ADDRESS });
  return new Client({ connection });
}

const sockets = setupSockets(app.server);

const shutdown = async () => {
  await sockets.close();
  await app.close();
  await pool.end();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: env.PORT, host: "0.0.0.0" });
app.log.info(`api started on :${env.PORT}`);
