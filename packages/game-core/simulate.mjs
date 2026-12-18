import { computeAwards, computeAwardsPodium } from "./src/rounds.ts";

let seed = 170126;
const random = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
};
for (const [size, podium] of [
  [5, false],
  [8, false],
  [8, true],
]) {
  for (const [people, bots] of [
    [4, 0],
    [4, 4],
    [32, 0],
  ]) {
    let fund = 0,
      paid = 0,
      humanNet = 0,
      refunds = 0,
      bonus = 0,
      insurance = 0;
    for (let r = 0; r < 100000; r++) {
      const choices = Array.from({ length: people + bots }, (_, i) => ({
        customerId: String(i),
        choiceId: i,
        toyId: random(size),
        amount: 50,
      }));
      const winners = new Set();
      while (winners.size < 3) winners.add(random(size));
      const result = podium
        ? computeAwardsPodium(choices, [...winners], 9500)
        : computeAwards(choices, [...winners][0], 9500);
      const sum = result.awards.reduce((s, a) => s + a.award, 0);
      if (sum + result.platformShare !== result.fund || result.platformShare < 0)
        throw Error("conservation");
      fund += result.fund;
      paid += sum;
      if (result.awards[0].isRefund) refunds++;
      const pools = Array(size).fill(0);
      for (const row of choices) pools[row.toyId] += row.amount;
      const supported = pools.filter(Boolean);
      const least = supported.length > 1 ? pools.indexOf(Math.min(...supported)) : -1;
      for (const a of result.awards.slice(0, people)) {
        if (a.isWin && choices[a.choiceId].toyId === least) bonus += a.award;
        humanNet += a.award - 50;
        insurance += (!a.isWin && !a.isRefund ? 25 : 0) - 10;
      }
    }
    console.log(
      size,
      podium ? "podium" : "single",
      people,
      bots,
      ((paid / fund) * 100).toFixed(2),
      refunds,
      (humanNet / people / 100000).toFixed(2),
      (insurance / people / 100000).toFixed(2),
      (bonus / people / 100000).toFixed(2),
      (1375 / 7 + (10 * (humanNet + bonus)) / people / 100000).toFixed(2),
    );
  }
}
