import type { Client } from "@temporalio/client";
import { WorkflowExecutionAlreadyStartedError } from "@temporalio/client";
import { DEFAULT_ROUND_CONFIG, RoundConfigObject, RoundConfigSchema } from "@toys/shared";
import type { Db } from "@toys/store";
import {
  auditLog,
  botSettings,
  credit,
  debit,
  featureFlags,
  forceFinishRound,
  games,
  inTransaction,
  toys,
  metricDaily,
  rounds,
  seasonalEvents,
} from "@toys/store";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAdmin } from "../auth.js";
import { broadcastMessage } from "../bot.js";
import { publishBalanceEvent } from "../choices.js";
import { invalidateThemeCache } from "../theme.js";

const GameUpsertBody = z.object({
  id: z.string().min(1).max(50).optional(),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/),
  title: z.string().min(2).max(100),
  isActive: z.boolean().default(true),
  config: RoundConfigObject.partial().optional(),
  previewImage: z.string().max(300).optional().nullable(),
});

const ToyBody = z.object({
  title: z.string().min(1).max(100),
  imageUrl: z.string().min(1).max(300),
  isAvailable: z.boolean().default(true),
});

const ToyPatchBody = ToyBody.partial();

const BalanceAdjustBody = z.object({
  customerId: z.string().uuid(),
  /** positive → credit, negative → debit */
  amount: z
    .number()
    .int()
    .refine((v) => v !== 0),
  reason: z.string().min(3).max(200),
});

export function registerAdminRoutes(
  app: FastifyInstance,
  db: Db,
  temporal: () => Promise<Client>,
): void {
  registerSeasonalAdminRoutes(app, db, temporal);
  app.get("/admin/games", { preHandler: requireAdmin }, async () => {
    const rows = await db.select().from(games).orderBy(games.createdAt);
    // Отдаём эффективный конфиг (схема дозаполняет дефолты): админка видит реальные значения,
    // даже если в jsonb записан частичный или legacy-конфиг.
    return {
      games: rows.map((g) => ({
        ...g,
        config: RoundConfigSchema.parse({ ...DEFAULT_ROUND_CONFIG, ...(g.config ?? {}) }),
      })),
    };
  });

  app.post("/admin/games", { preHandler: requireAdmin }, async (req, reply) => {
    const body = GameUpsertBody.parse(req.body);
    const id = body.id ?? body.slug;
    const created = await db
      .insert(games)
      .values({
        id,
        slug: body.slug,
        title: body.title,
        isActive: body.isActive,
        config: { ...DEFAULT_ROUND_CONFIG, ...(body.config ?? {}) },
        previewImage: body.previewImage ?? `/content/variants/${body.slug}/preview.svg`,
      })
      .onConflictDoUpdate({
        target: games.slug,
        set: {
          title: body.title,
          isActive: body.isActive,
          config: { ...DEFAULT_ROUND_CONFIG, ...(body.config ?? {}) },
        },
      })
      .returning();
    await audit(db, req, "game.upsert", body);
    return reply.code(201).send(created[0]);
  });

  app.patch("/admin/games/:slug", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const body = GameUpsertBody.partial().parse(req.body);
    const updated = await db
      .update(games)
      .set({
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.config !== undefined
          ? { config: { ...DEFAULT_ROUND_CONFIG, ...body.config } }
          : {}),
        ...(body.previewImage !== undefined ? { previewImage: body.previewImage } : {}),
      })
      .where(eq(games.slug, slug))
      .returning();
    if (!updated[0]) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    await audit(db, req, "game.patch", { slug, ...body });
    return updated[0];
  });

  app.post("/admin/games/:slug/toys", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const body = ToyBody.parse(req.body);
    const game = await db.select({ id: games.id }).from(games).where(eq(games.slug, slug)).limit(1);
    if (!game[0]) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    const created = await db
      .insert(toys)
      .values({
        gameId: game[0].id,
        title: body.title,
        imageUrl: body.imageUrl,
        isAvailable: body.isAvailable,
      })
      .returning();
    await audit(db, req, "toy.create", { slug, ...body });
    return reply.code(201).send(created[0]);
  });

  app.patch("/admin/toys/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = ToyPatchBody.parse(req.body);
    const updated = await db
      .update(toys)
      .set({
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl } : {}),
        ...(body.isAvailable !== undefined ? { isAvailable: body.isAvailable } : {}),
      })
      .where(eq(toys.id, id))
      .returning();
    if (!updated[0]) {
      return reply.code(404).send({ code: "not_found", message: "toy not found" });
    }
    await audit(db, req, "toy.patch", { id, ...body });
    return updated[0];
  });

  app.get("/admin/games/:slug/toys", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const gameId = await gameIdBySlug(db, slug);
    if (!gameId) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    const rows = await db
      .select()
      .from(toys)
      .where(eq(toys.gameId, gameId))
      .orderBy(toys.id);
    return { toys: rows };
  });

  app.post("/admin/balance-adjust", { preHandler: requireAdmin }, async (req) => {
    const body = BalanceAdjustBody.parse(req.body);
    const newBalance = await inTransaction(db, async (tx) => {
      const move = body.amount > 0 ? credit : debit;
      return move(tx, body.customerId, Math.abs(body.amount), "Admin", {
        sourceType: "admin_adjust",
        sourceId: { reason: body.reason, by: req.customer?.telegramUserId.toString() },
      });
    });
    await audit(db, req, "balance.adjust", body);
    await publishBalanceEvent(body.customerId, Number(newBalance));
    return { balance: Number(newBalance) };
  });

  app.get("/admin/audit", { preHandler: requireAdmin }, async (req) => {
    const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .parse((req.query as { limit?: string }).limit);
    const rows = await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(limit);
    return { entries: rows };
  });

  app.post("/admin/broadcast", { preHandler: requireAdmin }, async (req) => {
    const body = z.object({ text: z.string().min(1).max(3500) }).parse(req.body);
    const res = await broadcastMessage(db, body.text);
    await audit(db, req, "broadcast", { text: body.text, ...res });
    return res;
  });

  app.get("/admin/stats", { preHandler: requireAdmin }, async (req) => {
    const days = z.coerce
      .number()
      .int()
      .min(1)
      .max(90)
      .default(14)
      .parse((req.query as { days?: string }).days);
    const rows = await db.select().from(metricDaily).orderBy(desc(metricDaily.day)).limit(days);
    return {
      days: rows.map((r) => ({
        day: r.day,
        dau: r.dau,
        newPlayers: r.newPlayers,
        choicesCount: r.choicesCount,
        starsIn: Number(r.starsIn),
        starsOut: Number(r.starsOut),
      })),
    };
  });

  // ---------- Боты-наполнители ----------

  const BotsBody = z.object({
    enabled: z.boolean(),
    botsCount: z.number().int().min(0).max(50),
    amountMin: z.number().int().min(1),
    amountMax: z.number().int().min(1),
  });

  app.get("/admin/games/:slug/bots", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const gameId = await gameIdBySlug(db, slug);
    if (!gameId) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    const rows = await db.select().from(botSettings).where(eq(botSettings.gameId, gameId)).limit(1);
    const row = rows[0];
    return {
      bots: {
        gameId,
        enabled: row?.enabled ?? false,
        botsCount: row?.botsCount ?? 4,
        amountMin: Number(row?.amountMin ?? 10),
        amountMax: Number(row?.amountMax ?? 100),
      },
    };
  });

  app.put("/admin/games/:slug/bots", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const body = BotsBody.parse(req.body);
    const gameId = await gameIdBySlug(db, slug);
    if (!gameId) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    const upserted = await db
      .insert(botSettings)
      .values({
        gameId,
        enabled: body.enabled,
        botsCount: body.botsCount,
        amountMin: BigInt(body.amountMin),
        amountMax: BigInt(body.amountMax),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: botSettings.gameId,
        set: {
          enabled: body.enabled,
          botsCount: body.botsCount,
          amountMin: BigInt(body.amountMin),
          amountMax: BigInt(body.amountMax),
          updatedAt: new Date(),
        },
      })
      .returning();
    await audit(db, req, "bots.upsert", { slug, ...body });
    return {
      gameId,
      enabled: upserted[0]?.enabled ?? body.enabled,
      botsCount: upserted[0]?.botsCount ?? body.botsCount,
      amountMin: Number(upserted[0]?.amountMin ?? body.amountMin),
      amountMax: Number(upserted[0]?.amountMax ?? body.amountMax),
    };
  });
}

// ---------- Сезонный движок (docs/02) ----------

const EventBody = z.object({
  code: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9_-]+$/),
  title: z.string().min(2).max(100),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  theme: z.record(z.string(), z.unknown()).optional().nullable(),
});

export function registerSeasonalAdminRoutes(
  app: FastifyInstance,
  db: Db,
  temporal: () => Promise<Client>,
): void {
  app.get("/admin/events", { preHandler: requireAdmin }, async () => {
    const rows = await db.select().from(seasonalEvents).orderBy(desc(seasonalEvents.startsAt));
    return { events: rows };
  });

  app.post("/admin/events", { preHandler: requireAdmin }, async (req, reply) => {
    const body = EventBody.parse(req.body);
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    if (endsAt <= startsAt) {
      return reply
        .code(400)
        .send({ code: "bad_window", message: "endsAt должен быть после startsAt" });
    }
    const created = await db
      .insert(seasonalEvents)
      .values({
        id: body.code,
        code: body.code,
        title: body.title,
        startsAt,
        endsAt,
        theme: (body.theme as object) ?? null,
        isEnabled: true,
      })
      .onConflictDoUpdate({
        target: seasonalEvents.code,
        set: { title: body.title, startsAt, endsAt, theme: (body.theme as object) ?? null },
      })
      .returning();
    await startSeasonalWorkflow(temporal, body.code, startsAt, endsAt);
    await audit(db, req, "event.upsert", body);
    invalidateThemeCache();
    return reply.code(201).send(created[0]);
  });

  app.patch("/admin/events/:code", { preHandler: requireAdmin }, async (req, reply) => {
    const { code } = req.params as { code: string };
    const body = z
      .object({
        title: z.string().min(2).max(100).optional(),
        isEnabled: z.boolean().optional(),
        theme: z.record(z.string(), z.unknown()).optional().nullable(),
      })
      .parse(req.body);
    const updated = await db
      .update(seasonalEvents)
      .set({
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
        ...(body.theme !== undefined ? { theme: (body.theme as object) ?? null } : {}),
      })
      .where(eq(seasonalEvents.code, code))
      .returning();
    if (!updated[0]) {
      return reply.code(404).send({ code: "not_found", message: "event not found" });
    }
    await audit(db, req, "event.patch", { code, ...body });
    invalidateThemeCache();
    // kill switch: выключение ивента = снять активность сразу (тема откатится по кэшу/workflow)
    if (body.isEnabled === false) {
      const handle = clientHandle(temporal, `seasonal-${code}`);
      await handle.cancel().catch(() => undefined);
    }
    return updated[0];
  });

  app.delete("/admin/events/:code", { preHandler: requireAdmin }, async (req, reply) => {
    const { code } = req.params as { code: string };
    const handle = clientHandle(temporal, `seasonal-${code}`);
    await handle.cancel().catch(() => undefined);
    const deleted = await db
      .delete(seasonalEvents)
      .where(eq(seasonalEvents.code, code))
      .returning();
    if (!deleted[0]) {
      return reply.code(404).send({ code: "not_found", message: "event not found" });
    }
    await audit(db, req, "event.delete", { code });
    invalidateThemeCache();
    return { ok: true };
  });

  // ---------- Флаги ----------

  app.get("/admin/flags", { preHandler: requireAdmin }, async () => {
    const rows = await db.select().from(featureFlags).orderBy(featureFlags.code);
    return { flags: rows };
  });

  app.put("/admin/flags/:code", { preHandler: requireAdmin }, async (req, reply) => {
    const { code } = req.params as { code: string };
    const body = z
      .object({
        isEnabled: z.boolean(),
        payload: z.record(z.string(), z.unknown()).optional().nullable(),
        requiredEventCode: z.string().max(50).optional().nullable(),
      })
      .parse(req.body);
    const upserted = await db
      .insert(featureFlags)
      .values({
        code,
        isEnabled: body.isEnabled,
        payload: (body.payload as object) ?? null,
        requiredEventCode: body.requiredEventCode ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: featureFlags.code,
        set: {
          isEnabled: body.isEnabled,
          payload: (body.payload as object) ?? null,
          requiredEventCode: body.requiredEventCode ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    await audit(db, req, "flag.upsert", { code, ...body });
    invalidateThemeCache();
    return reply.code(201).send(upserted[0]);
  });

  // ---------- Раунды ----------

  app.get("/admin/rounds", { preHandler: requireAdmin }, async (req) => {
    const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20)
      .parse((req.query as { limit?: string }).limit);
    const rows = await db.select().from(rounds).orderBy(desc(rounds.id)).limit(limit);
    return { rounds: rows };
  });

  app.post("/admin/rounds/:id/force-finish", { preHandler: requireAdmin }, async (req, reply) => {
    const id = z.coerce
      .number()
      .int()
      .positive()
      .parse((req.params as { id: string }).id);
    const rows = await db
      .select({ workflowId: rounds.workflowId, state: rounds.state })
      .from(rounds)
      .where(eq(rounds.id, id))
      .limit(1);
    const round = rows[0];
    if (!round) {
      return reply.code(404).send({ code: "not_found", message: "round not found" });
    }
    if (round.workflowId) {
      const handle = clientHandle(temporal, round.workflowId);
      await handle.cancel().catch(() => undefined);
    }
    const result = await forceFinishRound(db, id);
    await audit(db, req, "round.force_finish", { id, ...result });
    return result;
  });


  const BackgroundBody = z.object({
    /** data URL jpeg/png от админ-кропа */
    dataBase64: z.string().startsWith("data:image/").max(2_800_000),
  });

  app.post("/admin/games/:slug/background", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const body = BackgroundBody.parse(req.body);
    const gameId = await gameIdBySlug(db, slug);
    if (!gameId) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    const base64 = body.dataBase64.slice(body.dataBase64.indexOf(",") + 1);
    const buffer = Buffer.from(base64, "base64");
    if (buffer.length === 0) {
      return reply.code(400).send({ code: "invalid_request", message: "пустой файл" });
    }
    const dir = resolveBackgroundDir();
    const toyDir = resolve(dir, slug);
    await mkdir(toyDir, { recursive: true });
    const url = `/uploads/${slug}/background.jpg`;
    await writeFile(resolve(toyDir, "background.jpg"), buffer);

    // фон живёт в theme.assets.background (ThemeSchema.assets — record)
    const rows = await db.select({ theme: games.theme }).from(games).where(eq(games.id, gameId));
    const theme = (rows[0]?.theme as { assets?: Record<string, string> } | null) ?? {};
    const nextTheme = { ...theme, assets: { ...(theme.assets ?? {}), background: url } };
    await db.update(games).set({ theme: nextTheme }).where(eq(games.id, gameId));
    await audit(db, req, "background.upload", { slug, url, bytes: buffer.length });
    return { url };
  });

  app.delete("/admin/games/:slug/background", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const gameId = await gameIdBySlug(db, slug);
    if (!gameId) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    await rm(resolve(resolveBackgroundDir(), slug, "background.jpg"), { force: true });
    const rows = await db.select({ theme: games.theme }).from(games).where(eq(games.id, gameId));
    const theme = (rows[0]?.theme as { assets?: Record<string, string> } | null) ?? {};
    const nextAssets = { ...(theme.assets ?? {}) };
    delete nextAssets.background;
    await db.update(games).set({ theme: { ...theme, assets: nextAssets } }).where(eq(games.id, gameId));
    await audit(db, req, "background.remove", { slug });
    return { ok: true };
  });
}

function clientHandle(temporal: () => Promise<Client>, workflowId: string) {
  // handle создается лениво — temporal() может кинуть при недоступности
  return {
    cancel: async () => {
      const client = await temporal();
      await client.workflow.getHandle(workflowId).cancel();
    },
  };
}

async function startSeasonalWorkflow(
  temporal: () => Promise<Client>,
  code: string,
  startsAt: Date,
  endsAt: Date,
): Promise<void> {
  const client = await temporal();
  try {
    await client.workflow.start("seasonalEventWorkflow", {
      workflowId: `seasonal-${code}`,
      args: [{ code, startsAtMs: startsAt.getTime(), endsAtMs: endsAt.getTime() }],
      taskQueue: "toys-main",
    });
  } catch (err) {
    if (err instanceof WorkflowExecutionAlreadyStartedError) {
      // даты могли поменяться — перезапускаем с новым окном
      await client.workflow
        .getHandle(`seasonal-${code}`)
        .cancel()
        .catch(() => undefined);
      await client.workflow.start("seasonalEventWorkflow", {
        workflowId: `seasonal-${code}`,
        args: [{ code, startsAtMs: startsAt.getTime(), endsAtMs: endsAt.getTime() }],
        taskQueue: "toys-main",
      });
    } else {
      throw err;
    }
  }

}

function resolveBackgroundDir(): string {
  if (process.env.UPLOADS_DIR) {
    return process.env.UPLOADS_DIR;
  }
  const fromApps = resolve(process.cwd(), "../../uploads");
  if (existsSync(fromApps)) {
    return fromApps;
  }
  return resolve(process.cwd(), "uploads");
}

async function gameIdBySlug(db: Db, slug: string): Promise<string | null> {
  const rows = await db.select({ id: games.id }).from(games).where(eq(games.slug, slug)).limit(1);
  return rows[0]?.id ?? null;
}

async function audit(
  db: Db,
  req: { customer?: { telegramUserId: bigint } },
  action: string,
  payload: unknown,
): Promise<void> {
  await db.insert(auditLog).values({
    adminTelegramId: req.customer?.telegramUserId ?? 0n,
    action,
    payload: payload as object,
  });
}
