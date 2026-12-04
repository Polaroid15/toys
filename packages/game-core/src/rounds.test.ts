import { describe, expect, it } from "vitest";
import {
  applyPointsDelta,
  type BetInput,
  canAcceptBet,
  computePayouts,
  pickWinner,
} from "./rounds.js";

const bets: BetInput[] = [
  { betId: 1, customerId: "u1", mascotId: 10, amount: 100 },
  { betId: 2, customerId: "u2", mascotId: 10, amount: 300 },
  { betId: 3, customerId: "u3", mascotId: 20, amount: 200 },
];

describe("computePayouts", () => {
  it("паримутюш: банк 600, победил маскот 10, RTP 95% → u1: 142, u2: 428, дом: 30", () => {
    const { payouts, bank, houseMargin } = computePayouts(bets, 10, 9500);
    expect(bank).toBe(600);
    // u1: floor(100 * 600 * 0.95 / 400) = 142; u2: floor(300 * 570 / 400) = 427
    const u1 = payouts.find((p) => p.betId === 1);
    const u2 = payouts.find((p) => p.betId === 2);
    const u3 = payouts.find((p) => p.betId === 3);
    expect(u1?.award).toBe(Math.floor((100 * 600 * 9500) / 10000 / 400));
    expect(u2?.award).toBe(Math.floor((300 * 600 * 9500) / 10000 / 400));
    expect(u3?.award).toBe(0);
    expect(u1?.isWin).toBe(true);
    expect(u3?.isWin).toBe(false);
    expect(paid(payouts) + houseMargin).toBe(600);
    expect(houseMargin).toBe(600 - 570 + 1); // floor-остатки уходят дому
  });

  it(" RTP 10000 — выплаты без маржи", () => {
    const { payouts, houseMargin } = computePayouts(bets, 10, 10000);
    expect(paid(payouts)).toBe(600);
    expect(houseMargin).toBe(0);
  });

  it("на победителя никто не поставил — полный возврат", () => {
    const { payouts, houseMargin } = computePayouts(bets, 99, 9500);
    expect(
      payouts.every((p) => p.isRefund && p.award === bets.find((b) => b.betId === p.betId)?.amount),
    ).toBe(true);
    expect(houseMargin).toBe(0);
  });

  it("пустой список ставок — пустой результат", () => {
    const { payouts, bank } = computePayouts([], 10, 9500);
    expect(payouts).toHaveLength(0);
    expect(bank).toBe(0);
  });
});

describe("pickWinner", () => {
  it("максимум очков", () => {
    expect(
      pickWinner([
        { mascotId: 1, points: 50, orderNumber: 1 },
        { mascotId: 2, points: 120, orderNumber: 2 },
        { mascotId: 3, points: 90, orderNumber: 3 },
      ]),
    ).toBe(2);
  });

  it("ничья — меньший orderNumber", () => {
    expect(
      pickWinner([
        { mascotId: 5, points: 100, orderNumber: 2 },
        { mascotId: 4, points: 100, orderNumber: 1 },
      ]),
    ).toBe(4);
  });

  it("пустой список → null", () => {
    expect(pickWinner([])).toBeNull();
  });
});

describe("canAcceptBet", () => {
  it("принимается в окне ставок до дедлайна", () => {
    expect(canAcceptBet({ state: "betting", choiceEndTime: 1000, now: 999 })).toBe(true);
  });
  it("после дедлайна и в других состояниях — нет", () => {
    expect(canAcceptBet({ state: "betting", choiceEndTime: 1000, now: 1000 })).toBe(false);
    expect(canAcceptBet({ state: "running", choiceEndTime: 1000, now: 500 })).toBe(false);
    expect(canAcceptBet({ state: "finished", choiceEndTime: 1000, now: 500 })).toBe(false);
  });
});

describe("applyPointsDelta", () => {
  it("накапливает очки только по указанным маскотам", () => {
    const mascots = [
      { mascotId: 1, points: 10, orderNumber: 1 },
      { mascotId: 2, points: 20, orderNumber: 2 },
    ];
    const next = applyPointsDelta(mascots, [
      { mascotId: 2, delta: 30 },
      { mascotId: 3, delta: 99 },
    ]);
    expect(next).toEqual([
      { mascotId: 1, points: 10, orderNumber: 1 },
      { mascotId: 2, points: 50, orderNumber: 2 },
    ]);
    expect(mascots[0]?.points).toBe(10); // исходник не мутируется
  });
});

function paid(payouts: { award: number }[]): number {
  return payouts.reduce((s, p) => s + p.award, 0);
}
