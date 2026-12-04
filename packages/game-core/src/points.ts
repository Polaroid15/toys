/**
 * Правило начисления очков (финализировано, docs/05-frontend.md):
 * участие — 10 очков (если была ставка), победа — +round(award).
 * Append-only PointsEntry пишется activity при финализации раунда.
 */
export type PointsRule = {
  participationPoints: number;
  /** сколько очков за каждую единицу выигрыша */
  winPointsPerAward: number;
};

export const DEFAULT_POINTS_RULE: PointsRule = {
  participationPoints: 10,
  winPointsPerAward: 1,
};

export function pointsForRound(
  rule: PointsRule,
  args: { hadChoice: boolean; awardAmount: number },
): number {
  let points = 0;
  if (args.hadChoice) {
    points += rule.participationPoints;
  }
  if (args.awardAmount > 0) {
    points += Math.round(args.awardAmount * rule.winPointsPerAward);
  }
  return points;
}

/**
 * Порог попадания в лидерборд: игроки с суммой очков меньше минимума
 * не попадают в таблицу (docs/05-frontend.md, по умолчанию 200).
 */
export const LEADERBOARD_MIN_POINTS_DEFAULT = 200;

export type LeaderboardEntryInput = {
  customerId: string;
  totalPoints: number;
};

export type RankedEntry = LeaderboardEntryInput & {
  rank: number;
  onBoard: boolean;
};

/**
 * Ранжирует и фильтрует по порогу. Возвращает таблицу (onBoard=true,
 * rank с 1) и позицию каждого игрока вне таблицы — для прогресс-бара
 * «Набери N очков».
 */
export function rankLeaderboard(
  entries: LeaderboardEntryInput[],
  minPoints: number = LEADERBOARD_MIN_POINTS_DEFAULT,
): RankedEntry[] {
  const sorted = [...entries].sort(
    (a, b) => b.totalPoints - a.totalPoints || a.customerId.localeCompare(b.customerId),
  );
  let rank = 0;
  return sorted.map((e) => ({
    ...e,
    onBoard: e.totalPoints >= minPoints,
    rank: e.totalPoints >= minPoints ? ++rank : 0,
  }));
}
