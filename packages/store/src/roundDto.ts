import { RoundConfigSchema, RoundDto, RoundState } from "@toys/shared";
import { eq } from "drizzle-orm";
import type { Db } from "./client.js";
import { mascots, roundMascots } from "./schema.js";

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
      mascotId: roundMascots.mascotId,
      orderNumber: roundMascots.orderNumber,
      points: roundMascots.points,
      totalChoice: roundMascots.totalChoice,
      usersCount: roundMascots.usersCount,
      isWin: roundMascots.isWin,
      title: mascots.title,
      imageUrl: mascots.imageUrl,
    })
    .from(roundMascots)
    .innerJoin(mascots, eq(mascots.id, roundMascots.mascotId))
    .where(eq(roundMascots.roundId, round.id))
    .orderBy(roundMascots.orderNumber);

  return RoundDto.parse({
    roundId: round.id,
    gameId,
    gameSlug,
    state: RoundState.parse(round.state),
    choiceEndTime: round.choiceEndTime.toISOString(),
    iterationsCount: round.iterationsCount,
    currentIteration: round.currentIteration,
    config: RoundConfigSchema.parse(round.config),
    mascots: rmRows.map((m) => ({
      id: m.mascotId,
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
