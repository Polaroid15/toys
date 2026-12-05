import { RoundConfigSchema, RoundDto, RoundState } from "@toys/shared";
import { eq } from "drizzle-orm";
import type { Db } from "./client.js";
import { toys, roundToys } from "./schema.js";

export type RoundRowLike = {
  id: number;
  state: string;
  choiceEndTime: Date;
  iterationsCount: number;
  currentIteration: number;
  config: unknown;
};

/** Единый сборщик RoundDto (api REST + worker realtime-события). */
export async function buildRoundDto(
  db: Db,
  gameId: string,
  gameSlug: string,
  round: RoundRowLike,
): Promise<RoundDto> {
  const rmRows = await db
    .select({
      toyId: roundToys.toyId,
      orderNumber: roundToys.orderNumber,
      points: roundToys.points,
      totalChoice: roundToys.totalChoice,
      usersCount: roundToys.usersCount,
      isWin: roundToys.isWin,
      title: toys.title,
      imageUrl: toys.imageUrl,
    })
    .from(roundToys)
    .innerJoin(toys, eq(toys.id, roundToys.toyId))
    .where(eq(roundToys.roundId, round.id))
    .orderBy(roundToys.orderNumber);

  return RoundDto.parse({
    roundId: round.id,
    gameId,
    gameSlug,
    state: RoundState.parse(round.state),
    choiceEndTime: round.choiceEndTime.toISOString(),
    iterationsCount: round.iterationsCount,
    currentIteration: round.currentIteration,
    config: RoundConfigSchema.parse(round.config),
    toys: rmRows.map((m) => ({
      id: m.toyId,
      title: m.title,
      imageUrl: m.imageUrl,
      orderNumber: m.orderNumber,
      points: m.points,
      totalChoice: Number(m.totalChoice),
      usersCount: m.usersCount,
      isWin: m.isWin,
    })),
  });
}
