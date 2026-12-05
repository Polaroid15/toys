import type { GameDto, RoundDto } from "@toys/shared";
import type { Db } from "@toys/store";
import { buildRoundDto, games, rounds } from "@toys/store";
import { and, desc, eq, ne } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { getCcu } from "../ccu.js";
import { makeChoice } from "../choices.js";

export function registerGameRoutes(app: FastifyInstance, db: Db): void {
  app.get("/games", async (): Promise<{ games: GameDto[] }> => {
    const rows = await db.select().from(games).where(eq(games.isActive, true));
    return {
      games: rows.map((g) => ({
        id: g.id,
        slug: g.slug,
        title: g.title,
        isActive: g.isActive,
        theme: (g.theme as GameDto["theme"]) ?? null,
        previewImage: g.previewImage ?? `/content/variants/${g.slug}/preview.svg`,
        ccu: getCcu(g.slug),
      })),
    };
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

  const ChoiceBody = z.object({
    roundId: z.number().int().positive(),
    mascotId: z.number().int().positive(),
    amount: z.number().int().positive(),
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
