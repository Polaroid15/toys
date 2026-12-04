import { describe, expect, it } from "vitest";
import {
  applyPointsDelta,
  type ChoiceInput,
  canAcceptChoice,
  computeAwards,
  pickWinner,
} from "./rounds.js";

const choices: ChoiceInput[] = [
  { choiceId: 1, customerId: "u1", mascotId: 10, amount: 100 },
  { choiceId: 2, customerId: "u2", mascotId: 10, amount: 300 },
  { choiceId: 3, customerId: "u3", mascotId: 20, amount: 200 },
];

describe("computeAwards", () => {
  it("фонд 600, победил маскот 10, RTP 95% → призы по долям, платформе остаток", () => {
    const { awards, fund, platformShare } = computeAwards(choices, 10, 9500);
    expect(fund).toBe(600);
    const a1 = awards.find((a) => a.choiceId === 1);
    const a2 = awards.find((a) => a.choiceId === 2);
    const a3 = awards.find((a) => a.choiceId === 3);
    expect(a1?.award).toBe(Math.floor((100 * 600 * 9500) / 10000 / 400));
    expect(a2?.award).toBe(Math.floor((300 * 600 * 9500) / 10000 / 400));
    expect(a3?.award).toBe(0);
    expect(a1?.isWin).toBe(true);
    expect(a3?.isWin).toBe(false);
    const paid = awards.reduce((s, a) => s + a.award, 0);
    expect(paid + platformShare).toBe(600);
    expect(platformShare).toBe(600 - 570 + 1); // floor-остатки остаются платформе
  });

  it("RTP 10000 — призы без доли платформы", () => {
    const { awards, platformShare } = computeAwards(choices, 10, 10000);
    const paid = awards.reduce((s, a) => s + a.award, 0);
    expect(paid).toBe(600);
    expect(platformShare).toBe(0);
  });

  it("победителя никто не поддержал — полный возврат", () => {
    const { awards, platformShare } = computeAwards(choices, 99, 9500);
    expect(awards.every((a) => a.isRefund)).toBe(true);
    const paid = awards.reduce((s, a) => s + a.award, 0);
    expect(paid).toBe(600);
    expect(platformShare).toBe(0);
  });

  it("пустой список выбора — пустой результат", () => {
    const { awards, fund } = computeAwards([], 10, 9500);
    expect(awards).toHaveLength(0);
    expect(fund).toBe(0);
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

describe("canAcceptChoice", () => {
  it("принимается в окне выбора до дедлайна", () => {
    expect(canAcceptChoice({ state: "choosing", choiceEndTime: 1000, now: 999 })).toBe(true);
  });
  it("после дедлайна и в других состояниях — нет", () => {
    expect(canAcceptChoice({ state: "choosing", choiceEndTime: 1000, now: 1000 })).toBe(false);
    expect(canAcceptChoice({ state: "running", choiceEndTime: 1000, now: 500 })).toBe(false);
    expect(canAcceptChoice({ state: "finished", choiceEndTime: 1000, now: 500 })).toBe(false);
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
