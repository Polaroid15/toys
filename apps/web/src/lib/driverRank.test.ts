import { expect, it } from "vitest";
import { bodies, carSeries, circuit, rankAt, series, thresholds } from "./driverRank.js";
import { DARK_THEME_UNLOCK_ROUNDS } from "./themeClient.js";

it("начинает с флага и меняет отделку через 1, 2, 3, 5, 8, 13 гонок", () => {
  expect(rankAt(0)).toMatchObject({ icon: -1, number: 0, to: 1 });
  [1, 3, 6, 11, 19, 32].forEach((n, i) => {
    expect(rankAt(n)).toMatchObject({ icon: 0, finish: i, number: i + 1 });
  });
  expect(rankAt(15)).toMatchObject({ from: 11, to: 19 });
  expect(DARK_THEME_UNLOCK_ROUNDS).toBe(15);
});
it("сохраняет последний значок до первого шага новой серии", () => {
  expect(rankAt(32)).toMatchObject({ icon: 0, finish: 5, to: 33 });
  expect(rankAt(33)).toMatchObject({ icon: 1, finish: 0, to: 35 });
  expect(rankAt(65)).toMatchObject({ icon: 2, finish: 0, to: 67 });
  expect(rankAt(circuit)).toMatchObject({ icon: 5, finish: 5, number: 36 });
  expect(rankAt(circuit + 1)).toMatchObject({ icon: 0, finish: 0, number: 37 });
});
it("всегда показывает достижимую следующую цель", () => {
  for (let i = 0; i < 500; i++) {
    const rank = rankAt(i);
    expect(rank.from).toBeLessThanOrEqual(i);
    expect(rank.to).toBeGreaterThan(i);
    expect(rank.to - i).toBeLessThanOrEqual(13);
  }
});

it("открывает кузова после руля и перед кубком", () => {
  expect([1, 33, 65, 97, 129, 161].map((n) => series[rankAt(n).icon])).toEqual([
    "Колесо",
    "Спидометр",
    "Шлем",
    "Руль",
    "Спорткары",
    "Кубок",
  ]);
  const targets = thresholds(0, carSeries);
  expect(targets).toEqual([129, 131, 134, 139, 147, 160]);
  expect(targets.map((n) => bodies[rankAt(n).finish])).toEqual(bodies);
  expect(thresholds(1, carSeries)[0]).toBe(129 + circuit);
});
