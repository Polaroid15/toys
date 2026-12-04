import { DEFAULT_ROUND_CONFIG, RoundConfigSchema } from "@toys/shared";
import type { Db } from "@toys/store";
import { auditLog, credit, debit, games, inTransaction, mascots } from "@toys/store";
import { desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAdmin } from "../auth.js";
import { publishBalanceEvent } from "../bets.js";

const GameUpsertBody = z.object({
  id: z.string().min(1).max(50).optional(),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/),
  title: z.string().min(2).max(100),
  isActive: z.boolean().default(true),
  config: RoundConfigSchema.partial().optional(),
  previewImage: z.string().max(300).optional().nullable(),
});

const MascotBody = z.object({
  title: z.string().min(1).max(100),
  imageUrl: z.string().min(1).max(300),
  isAvailable: z.boolean().default(true),
});

const MascotPatchBody = MascotBody.partial();

const BalanceAdjustBody = z.object({
  customerId: z.string().uuid(),
  /** positive → credit, negative → debit */
  amount: z
    .number()
    .int()
    .refine((v) => v !== 0),
  reason: z.string().min(3).max(200),
});

export function registerAdminRoutes(app: FastifyInstance, db: Db): void {
  app.get("/admin/games", { preHandler: requireAdmin }, async () => {
    const rows = await db.select().from(games).orderBy(games.createdAt);
    return { games: rows };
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

  app.post("/admin/games/:slug/mascots", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const body = MascotBody.parse(req.body);
    const game = await db.select({ id: games.id }).from(games).where(eq(games.slug, slug)).limit(1);
    if (!game[0]) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    const created = await db
      .insert(mascots)
      .values({
        gameId: game[0].id,
        title: body.title,
        imageUrl: body.imageUrl,
        isAvailable: body.isAvailable,
      })
      .returning();
    await audit(db, req, "mascot.create", { slug, ...body });
    return reply.code(201).send(created[0]);
  });

  app.patch("/admin/mascots/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = MascotPatchBody.parse(req.body);
    const updated = await db
      .update(mascots)
      .set({
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl } : {}),
        ...(body.isAvailable !== undefined ? { isAvailable: body.isAvailable } : {}),
      })
      .where(eq(mascots.id, id))
      .returning();
    if (!updated[0]) {
      return reply.code(404).send({ code: "not_found", message: "mascot not found" });
    }
    await audit(db, req, "mascot.patch", { id, ...body });
    return updated[0];
  });

  app.get("/admin/games/:slug/mascots", { preHandler: requireAdmin }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const gameId = await gameIdBySlug(db, slug);
    if (!gameId) {
      return reply.code(404).send({ code: "not_found", message: "game not found" });
    }
    const rows = await db
      .select()
      .from(mascots)
      .where(eq(mascots.gameId, gameId))
      .orderBy(mascots.id);
    return { mascots: rows };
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
