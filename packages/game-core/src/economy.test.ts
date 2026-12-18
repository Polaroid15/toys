import { expect, it } from "vitest";
import { nextFeeBps, settleAlpha } from "./economy.js";

const rows = [10, 20, 30, 40].map((amount, i) => ({
  choiceId: i,
  customerId: String(Math.floor(i / 2)),
  toyId: i < 2 ? 1 : i,
  amount,
}));
it("keeps all caps accounted for across ties, empty lanes, refunds and golden rounds", () => {
  for (const winners of [[], [5], [1], [2, 1, 7], [1, 2, 3]]) {
    for (const rate of [9200, 9500, 9999, 10000]) {
      const result = settleAlpha(rows, winners, rate);
      expect(result.awards.reduce((s, a) => s + a.award, 0) + result.platformShare).toBe(100);
      expect(result.platformShare).toBe(
        !winners.includes(1) ? 0 : Math.round((10000 - rate) / 100),
      );
      if (!winners.includes(1)) expect(result.awards.map((a) => a.award)).toEqual([10, 20, 30, 40]);
    }
  }
  expect(settleAlpha(rows, [1, 2, 7], 9500).awards.map((a) => a.award)).toEqual([12, 23, 34, 26]);
});
it("limits the global daily step and ignores older history", () => {
  const target = { eligible: 8000, volume: 10000, net: -150, fees: 400 };
  expect(nextFeeBps([])).toBe(500);
  expect(nextFeeBps([{ ...target, net: 100000 }, ...Array(30).fill(target)])).toBe(500);
  expect(nextFeeBps([{ ...target, net: 3000 }])).toBe(600);
  expect(nextFeeBps([{ ...target, net: 3000 }], 780)).toBe(800);
  expect(nextFeeBps([{ ...target, net: -3000 }], 30)).toBe(0);
});

it("returns the same total for split support", () => {
  const a = settleAlpha(rows, [1, 2], 9500);
  const b = settleAlpha(
    [{ choiceId: 0, customerId: "0", toyId: 1, amount: 30 }, ...rows.slice(2)],
    [1, 2],
    9500,
  );
  expect(a.awards.filter((c) => c.customerId === "0").reduce((sum, c) => sum + c.award, 0)).toEqual(
    b.awards[0]?.award,
  );
  expect(a.awards.reduce((sum, c) => sum + (c.returnAmount ?? 0), 0)).toBe(66);
});
