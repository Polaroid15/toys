import { describe, expect, it } from "vitest";
import {
  DEFAULT_POINTS_RULE,
  LEADERBOARD_MIN_POINTS_DEFAULT,
  pointsForRound,
  rankLeaderboard,
} from "./points.js";

describe("pointsForRound", () => {
  it("участие без выигрыша = participation points", () => {
    expect(pointsForRound(DEFAULT_POINTS_RULE, { hadChoice: true, awardAmount: 0 })).toBe(10);
  });

  it("участие + победа = 10 + round(award)", () => {
    expect(pointsForRound(DEFAULT_POINTS_RULE, { hadChoice: true, awardAmount: 123.4 })).toBe(133);
  });

  it("без ставки очков нет (даже при award — невозможная ситуация, но безопасно)", () => {
    expect(pointsForRound(DEFAULT_POINTS_RULE, { hadChoice: false, awardAmount: 0 })).toBe(0);
  });

  it("win с award=0 и ставкой = только participation", () => {
    expect(pointsForRound(DEFAULT_POINTS_RULE, { hadChoice: true, awardAmount: 0.2 })).toBe(10);
  });
});

describe("rankLeaderboard", () => {
  const entries = [
    { customerId: "a", totalPoints: 150 },
    { customerId: "b", totalPoints: 500 },
    { customerId: "c", totalPoints: 200 },
    { customerId: "d", totalPoints: 199 },
    { customerId: "e", totalPoints: 500 },
  ];

  it("порог 200: b и e (500) делят верх, c на границе проходит, a и d не в таблице", () => {
    const ranked = rankLeaderboard(entries);
    const onBoard = ranked.filter((e) => e.onBoard);
    expect(onBoard.map((e) => e.customerId)).toEqual(["b", "e", "c"]);
    expect(onBoard.map((e) => e.rank)).toEqual([1, 2, 3]);
    const offBoard = ranked.filter((e) => !e.onBoard);
    expect(offBoard.map((e) => e.rank)).toEqual([0, 0]);
  });

  it("сортировка стабильна по очкам, при равенстве — по id", () => {
    const ranked = rankLeaderboard(entries);
    expect(ranked[0]?.customerId).toBe("b");
    expect(ranked[1]?.customerId).toBe("e");
  });

  it("порог конфигурируется", () => {
    const ranked = rankLeaderboard(entries, 300);
    expect(ranked.filter((e) => e.onBoard).map((e) => e.customerId)).toEqual(["b", "e"]);
    expect(LEADERBOARD_MIN_POINTS_DEFAULT).toBe(200);
  });
});
