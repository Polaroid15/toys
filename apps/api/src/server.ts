import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { Client, Connection } from "@temporalio/client";
import type { ThemeResponse } from "@toys/shared";
import { createDb } from "@toys/store";
import Fastify from "fastify";
import { env } from "./env.js";
import { startOtel } from "./otel.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerAlbum } from "./routes/album.js";
import { registerAlphaRoutes } from "./routes/alpha.js";
import { registerAnalytics } from "./routes/analytics.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerDailyRoutes } from "./routes/daily.js";
import { registerGameRoutes } from "./routes/games.js";
import { registerLeaderboardRoutes } from "./routes/leaderboard.js";
import { registerLegalRoutes } from "./routes/legal.js";
import { registerMeRoutes } from "./routes/me.js";
import { registerQuestRoutes } from "./routes/quests.js";
import { registerReferralRoutes } from "./routes/referrals.js";
import { registerSeasonalRoutes } from "./routes/seasonal.js";
import { registerSecondChanceRoutes } from "./routes/secondChance.js";
import { setupSockets } from "./socket.js";
import { resolveTheme } from "./theme.js";

await startOtel();

const app = Fastify({
  logger: {
    level: env.NODE_ENV === "production" ? "info" : "debug",
    transport: env.NODE_ENV === "production" ? undefined : { target: "pino-pretty" },
  },
});

const { db, pool } = createDb(env.DATABASE_URL);

// Контент (SVG-игрушки вариантов): <repo>/content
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

// Загруженные фоны вариантов (rw): UPLOADS_DIR/<slug>/background.jpg
const uploadsDir = resolveUploadsDir();
if (existsSync(uploadsDir)) {
  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: "/uploads/",
    decorateReply: false,
    maxAge: "5m",
  });
} else {
  app.log.warn(`uploads dir not found: ${uploadsDir}`);
}

function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR) {
    return process.env.UPLOADS_DIR;
  }
  const fromApps = resolve(process.cwd(), "../../uploads");
  if (existsSync(fromApps)) {
    return fromApps;
  }
  return resolve(process.cwd(), "uploads");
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

// Глобальный лимит + строгий на auth/claim (в альфе — публичный туннель)
await app.register(rateLimit, { global: true, max: 300, timeWindow: "1 minute" });

registerAuthRoutes(app, db);
registerAlphaRoutes(app, db);
registerMeRoutes(app, db);
registerAlbum(app, db);
registerGameRoutes(app, db);
registerLeaderboardRoutes(app, db);
registerLegalRoutes(app, db);
registerQuestRoutes(app, db);
registerAnalytics(app, db);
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

// Собранный фронт (альфа: один origin на всё) — env WEB_DIST, SPA-fallback
const webDist = process.env.WEB_DIST;
if (webDist && existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist, prefix: "/", decorateReply: false });
  const indexHtmlPath = resolve(webDist, "index.html");
  const apiPrefixes = [
    "/games",
    "/auth",
    "/me",
    "/leaderboard",
    "/theme",
    "/seasonal",
    "/daily",
    "/second-chance",
    "/admin",
    "/bot",
    "/analytics",
    "/topup",
    "/alpha",
    "/quests",
    "/streak",
    "/legal",
    "/health",
  ];
  app.setNotFoundHandler((req, reply) => {
    if (
      req.method === "GET" &&
      !apiPrefixes.some(
        (p) => req.url === p || req.url.startsWith(`${p}/`) || req.url.startsWith(`${p}?`),
      )
    ) {
      // читаешь каждый раз: пересборка фронта видна без рестарта api
      return reply.type("text/html; charset=utf-8").send(readFileSync(indexHtmlPath, "utf8"));
    }
    return reply.code(404).send({ code: "not_found", message: "route not found" });
  });
} else {
  app.log.warn("WEB_DIST not set — фронт раздаётся отдельно (dev 5173)");
}

const sockets = await setupSockets(app.server, db);

const shutdown = async () => {
  await sockets.close();
  await app.close();
  await pool.end();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: env.PORT, host: "0.0.0.0" });
app.log.info(`api started on :${env.PORT}`);
