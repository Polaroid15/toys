import { drawRace, raceRates } from "@toys/shared";
import { expect, it } from "vitest";

const poolOf = (count: number) => Array.from({ length: count }, (_, i) => ({ cardNumber: i + 1 }));
for (const [slug, lanes, common, base, special] of [
  ["neuralogo", 6, 6, 90, [27.5, 27.5, 5]],
  ["olymp", 5, 5, 84, [30, 30, 15, 5]],
  ["animals", 5, 8, 52.5, [30, 30, 15, 5]],
  ["shapes", 8, 8, 90, [30, 30, 15, 5]],
  ["fruits", 8, 8, 90, [30, 30, 15, 5]],
] as const) {
  it(`${slug}: unique boards, published rates and random lanes`, () => {
    let seed = 2027;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const expected = [...Array<number>(common).fill(base), ...special];
    const pool = poolOf(expected.length).reverse();
    expect(raceRates(slug, pool, lanes)?.rates).toEqual(expected);
    const counts = pool.map(() => Array<number>(lanes).fill(0));
    for (let i = 0; i < 100000; i++) {
      const { board, standard } = drawRace(slug, pool, lanes, random);
      if (!standard || new Set(board).size !== lanes || board.length !== lanes)
        throw Error("invalid board");
      board.forEach((toy, lane) => {
        const row = counts[toy.cardNumber - 1];
        if (!row) throw Error("unknown card");
        row[lane] = (row[lane] ?? 0) + 1;
      });
    }
    const rates = counts.map((row) => row.reduce((a, b) => a + b) / 1000);
    console.log(slug, rates.join(", "));
    counts.forEach((row, i) => {
      const rate = expected[i],
        observed = rates[i];
      if (!rate || !observed) throw Error("missing card");
      expect(Math.abs(observed - rate)).toBeLessThan(0.6);
      for (const n of row) expect(Math.abs(n / 1000 - rate / lanes)).toBeLessThan(0.5);
    });
  });
}
it("handles an incomplete pool without inventing cards", () => {
  const small = poolOf(5);
  const { board, standard } = drawRace("olymp", small, 5, () => 0);
  expect(standard).toBe(false);
  expect(new Set(board)).toEqual(new Set(small));
});
