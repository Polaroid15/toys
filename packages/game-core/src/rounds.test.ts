import { describe, expect, it } from "vitest";
import {
  applyPointsDelta,
  type ChoiceInput,
  canAcceptChoice,
  computeAwards,
  computeAwardsPodium,
  pickWinner,
  pickWinners,
} from "./rounds.js";

const choices: ChoiceInput[] = [
  { choiceId: 1, customerId: "u1", toyId: 10, amount: 100 },
  { choiceId: 2, customerId: "u2", toyId: 10, amount: 300 },
  { choiceId: 3, customerId: "u3", toyId: 20, amount: 200 },
];

describe("computeAwards", () => {
  it("фонд 600, победила игрушка 10, RTP 95% → призы по долям, платформе остаток", () => {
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
        { toyId: 1, points: 50, orderNumber: 1 },
        { toyId: 2, points: 120, orderNumber: 2 },
        { toyId: 3, points: 90, orderNumber: 3 },
      ]),
    ).toBe(2);
  });

  it("ничья — меньший orderNumber", () => {
    expect(
      pickWinner([
        { toyId: 5, points: 100, orderNumber: 2 },
        { toyId: 4, points: 100, orderNumber: 1 },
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
  it("накапливает очки только по указанным игрушкам", () => {
    const toys = [
      { toyId: 1, points: 10, orderNumber: 1 },
      { toyId: 2, points: 20, orderNumber: 2 },
    ];
    const next = applyPointsDelta(toys, [
      { toyId: 2, delta: 30 },
      { toyId: 3, delta: 99 },
    ]);
    expect(next).toEqual([
      { toyId: 1, points: 10, orderNumber: 1 },
      { toyId: 2, points: 50, orderNumber: 2 },
    ]);
    expect(toys[0]?.points).toBe(10); // исходник не мутируется
  });
});

describe("computeAwardsPodium", () => {
  const podiumChoices: ChoiceInput[] = [
    { choiceId: 1, customerId: "u1", toyId: 10, amount: 100 },
    { choiceId: 2, customerId: "u2", toyId: 20, amount: 300 },
    { choiceId: 3, customerId: "u3", toyId: 20, amount: 100 },
    { choiceId: 4, customerId: "u4", toyId: 30, amount: 50 },
    { choiceId: 5, customerId: "u5", toyId: 40, amount: 50 },
  ];

  it("пул 570 делится на 3 части по 190, внутри части — по долям; консервация", () => {
    const { awards, fund, platformShare } = computeAwardsPodium(
      podiumChoices,
      [10, 20, 30],
      9500,
    );
    expect(fund).toBe(600);
    // призовой пул 570 → части по 190
    const a1 = awards.find((a) => a.choiceId === 1);
    expect(a1?.award).toBe(190); // единственный ставивший на лидера 10
    const a2 = awards.find((a) => a.choiceId === 2);
    expect(a2?.award).toBe(Math.floor((300 * 190) / 400));
    const a3 = awards.find((a) => a.choiceId === 3);
    expect(a3?.award).toBe(Math.floor((100 * 190) / 400));
    const a4 = awards.find((a) => a.choiceId === 4);
    expect(a4?.award).toBe(190); // единственный ставивший на лидера 30
    const a5 = awards.find((a) => a.choiceId === 5);
    expect(a5?.isWin).toBe(false); // 40 — вне тройки
    const paid = awards.reduce((s, a) => s + a.award, 0);
    expect(paid + platformShare).toBe(600);
    expect(awards.every((a) => Number.isInteger(a.award))).toBe(true);
  });

  it("часть лидера без ставивших уходит платформе", () => {
    const few: ChoiceInput[] = [
      { choiceId: 1, customerId: "u1", toyId: 10, amount: 100 },
      { choiceId: 2, customerId: "u2", toyId: 20, amount: 200 },
    ];
    const { awards, platformShare } = computeAwardsPodium(few, [10, 20, 30], 9500);
    const paid = awards.reduce((s, a) => s + a.award, 0);
    // пул 285 → части по 95; на 30 не ставили → её часть 95 платформе,
    // плюс rtp-остаток фонда 15: 110
    expect(paid).toBe(190);
    expect(platformShare).toBe(110);
    expect(platformShare + paid).toBe(300);
  });

  it("на всю тройку не ставили — полный возврат", () => {
    const { awards, platformShare } = computeAwardsPodium(podiumChoices, [77, 78, 79], 9500);
    expect(awards.every((a) => a.isRefund && a.award > 0)).toBe(true);
    expect(platformShare).toBe(0);
  });

  it("isWin только у поддержавших тройку", () => {
    const { awards } = computeAwardsPodium(podiumChoices, [10, 20, 30], 9500);
    expect(awards.find((a) => a.choiceId === 5)?.isWin).toBe(false);
    expect(awards.find((a) => a.choiceId === 1)?.isWin).toBe(true);
    expect(awards.find((a) => a.choiceId === 3)?.isWin).toBe(true);
  });
});

describe("pickWinners", () => {
  const toys = [
    { toyId: 1, points: 50, orderNumber: 1 },
    { toyId: 2, points: 90, orderNumber: 2 },
    { toyId: 3, points: 90, orderNumber: 3 },
    { toyId: 4, points: 10, orderNumber: 4 },
  ];

  it("топ-3 упорядоченно, ничья по orderNumber", () => {
    expect(pickWinners(toys, 3)).toEqual([2, 3, 1]);
  });

  it("count больше списка — все", () => {
    expect(pickWinners(toys, 10)).toHaveLength(4);
  });

  it("пустой список → пусто", () => {
    expect(pickWinners([], 3)).toEqual([]);
  });
});
