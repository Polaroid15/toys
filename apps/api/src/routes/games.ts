import { mergeTheme } from "@toys/game-core";
import {
  DEFAULT_ROUND_CONFIG,
  DEFAULT_THEME,
  GameDto,
  RoundConfigSchema,
  type RoundDto,
} from "@toys/shared";
import type { Db } from "@toys/store";
import { buildRoundDto, games, rounds, roundToys, toys } from "@toys/store";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { getCcu } from "../ccu.js";
import { makeChoice } from "../choices.js";

/** Бейдж лобби по конфигу варианта: ротация → easy, подиум → norm, классика → rich. */
function lobbyModeOf(config: unknown): GameDto["mode"] {
  const cfg = RoundConfigSchema.parse({ ...DEFAULT_ROUND_CONFIG, ...(config ?? {}) });
  if (cfg.winnerMode === "olymp") return "olymp";
  if (cfg.winnerMode === "podium3") {
    return "norm";
  }
  return cfg.toysPerRound <= 6 ? "easy" : "rich";
}

export function registerGameRoutes(app: FastifyInstance, db: Db): void {
  let pending: Promise<{ games: GameDto[] }> | undefined;
  async function catalog() {
    const rows = await db
      .select({
        id: games.id,
        slug: games.slug,
        title: games.title,
        isActive: games.isActive,
        theme: games.theme,
        config: games.config,
        previewImage: games.previewImage,
        previews: sql<
          string[]
        >`ARRAY(SELECT image_url FROM toy WHERE game_id="game"."id" AND is_available ORDER BY id LIMIT 5)`,
      })
      .from(games)
      .where(eq(games.isActive, true))
      .orderBy(games.slug);
    return {
      games: rows.map((g) =>
        GameDto.parse({
          id: g.id,
          slug: g.slug,
          title: g.title,
          isActive: g.isActive,
          theme: g.theme ? mergeTheme(DEFAULT_THEME, g.theme) : null,
          previewImage: g.previewImage ?? `/content/variants/${g.slug}/preview.svg`,
          previewToys: g.previews,
          ccu: getCcu(g.slug),
          mode: lobbyModeOf(g.config),
        }),
      ),
    };
  }
  app.get("/games", async () => {
    pending ??= catalog().finally(() => {
      pending = undefined;
    });
    return pending;
  });

  app.get(
    "/games/:slug/rounds/active",
    { preHandler: requireAuth },
    async (req, reply): Promise<{ round: RoundDto | null } | { code: string; message: string }> => {
      const { slug } = req.params as { slug: string };
      const game = await db
        .select({ id: games.id })
        .from(games)
        .where(eq(games.slug, slug))
        .limit(1);
      if (!game[0]) {
        return reply.code(404).send({ code: "not_found", message: "game not found" }) as never;
      }
      const gameId = game[0].id;
      const roundRows = await db
        .select()
        .from(rounds)
        .where(and(eq(rounds.gameId, gameId), ne(rounds.state, "finished")))
        .orderBy(desc(rounds.id))
        .limit(1);
      const round = roundRows[0];
      if (!round) {
        return { round: null };
      }
      return {
        round: await buildRoundDto(db, gameId, slug, {
          id: round.id,
          state: round.state,
          choiceEndTime: round.choiceEndTime,
          iterationsCount: round.iterationsCount,
          currentIteration: round.currentIteration,
          config: round.config,
        }),
      };
    },
  );

  app.get(
    "/games/:slug/last-winner",
    { preHandler: requireAuth },
    async (req, reply): Promise<{ winner: { title: string; imageUrl: string } | null }> => {
      const { slug } = req.params as { slug: string };
      const game = await db
        .select({ id: games.id })
        .from(games)
        .where(eq(games.slug, slug))
        .limit(1);
      if (!game[0]) {
        return reply.code(404).send({ code: "not_found", message: "game not found" }) as never;
      }
      const rows = await db
        .select({ title: toys.title, imageUrl: toys.imageUrl })
        .from(rounds)
        .innerJoin(roundToys, and(eq(roundToys.roundId, rounds.id), eq(roundToys.isWin, true)))
        .innerJoin(toys, eq(toys.id, roundToys.toyId))
        .where(and(eq(rounds.gameId, game[0].id), eq(rounds.state, "finished")))
        .orderBy(desc(rounds.id))
        .limit(1);
      return { winner: rows[0] ?? null };
    },
  );

  const ChoiceBody = z.object({
    roundId: z.number().int().positive(),
    toyId: z.number().int().positive(),
    amount: z.number().int().positive(),
    insured: z.boolean().optional(),
    idempotencyKey: z.string().uuid(),
  });

  app.post("/games/:slug/choices", { preHandler: requireAuth }, async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const parsed = ChoiceBody.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ code: "invalid_request", message: parsed.error.issues[0]?.message });
    }
    const result = await makeChoice(db, slug, req.customer?.customerId as string, parsed.data);
    if (result.ok === false) {
      return reply.code(result.status).send({ code: result.code, message: result.message });
    }
    return reply.code(201).send(result.value);
  });
}
