import { RoundConfigSchema, RoundDto, RoundState } from "@toys/shared";
import { and, countDistinct, eq } from "drizzle-orm";
import type { Db } from "./client.js";
import { choices, customers, roundToys, toys } from "./schema.js";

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

  const [bots] = await db
    .select({ count: countDistinct(choices.customerId) })
    .from(choices)
    .innerJoin(customers, eq(customers.id, choices.customerId))
    .where(and(eq(choices.roundId, round.id), eq(customers.isBot, true)));
  return RoundDto.parse({
    botCount: bots?.count ?? 0,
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
