// Node 24. Сценарии с конечными балансами, без персонализации доли.
import assert from "node:assert/strict";
import { nextFeeBps, settleAlpha } from "./src/economy.ts";

function run(name, seats, joins, initial, seed) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = (list) => list[Math.floor(random() * list.length)];
  const players = Array.from({ length: initial ? 2000 : 0 }, () => ({ balance: initial }));
  const total = () => players.reduce((s, p) => s + p.balance, 0);
  const days = [],
    windows = [];
  let fee = 500,
    empty = 0,
    attempts = 0,
    rounds = 0;
  for (let day = 0; day < 180; day++) {
    const start = total();
    fee = nextFeeBps(days, fee);
    const daily = { volume: 0, fees: 0, eligible: 0 };
    const active = new Set();
    for (let n = 0; n < (day === 0 && !initial ? 2000 : joins); n++) {
      const player = { balance: 300 };
      if (players.length && random() < 0.2) {
        player.balance += 5;
        pick(players).balance += 5;
      }
      players.push(player);
      if (active.size < 400) active.add(player);
    }
    while (active.size < 400) active.add(pick(players));
    const pool = [...active];
    for (const p of pool) {
      p.rounds = 0;
      p.recovered = false;
      if (random() < 0.7) p.balance += pick([1, 1, 1, 2, 2, 3, 4]);
      if (random() < 0.6) p.balance += pick([1, 2, 3]);
      if (day % 60 < 7) p.balance += 2;
    }
    for (const prize of [5, 3, 2]) pick(pool).balance += prize;
    for (let i = 0; i < 600; i++) {
      const golden = random() < 0.15;
      const winners = random() < 0.3 ? [0, 1, 2] : [0];
      const selected = new Set();
      while (selected.size < seats) selected.add(pick(pool));
      const choices = [];
      for (const p of selected) {
        attempts++;
        if (p.balance < 10 && !p.recovered) {
          p.balance = 20;
          p.recovered = true;
        }
        if (p.balance < 10) {
          empty++;
          continue;
        }
        const amount = Math.min(p.balance, pick([10, 10, 15, 20, 25]));
        p.balance -= amount;
        daily.volume += amount;
        if (++p.rounds === 3 && random() < 0.65) p.balance += 2;
        choices.push({
          choiceId: choices.length,
          customerId: String(choices.length),
          toyId: Math.floor(random() * 5),
          amount,
          p,
        });
      }
      if (!choices.length) continue;
      rounds++;
      const { fund, platformShare, awards } = settleAlpha(
        choices,
        winners,
        golden ? 10000 : 10000 - fee,
      );
      assert.equal(fund, platformShare + awards.reduce((s, a) => s + a.award, 0));
      daily.fees += platformShare;
      if (!golden && awards.some((a) => a.isWin)) daily.eligible += fund;
      for (const a of awards) {
        const p = choices[a.choiceId].p;
        p.balance += a.award;
      }
    }
    daily.net = total() - start;
    days.push(daily);
    if (day >= 29) {
      const sum = (k) => days.slice(-30).reduce((s, d) => s + d[k], 0);
      windows.push((-100 * sum("net")) / sum("volume"));
    }
  }
  const pct = (n) => Number(n.toFixed(2));
  console.log({
    name,
    rounds,
    first: pct(windows[0]),
    last: pct(windows.at(-1)),
    min: pct(Math.min(...windows)),
    max: pct(Math.max(...windows)),
    inBand: windows.filter((v) => v >= 1 && v <= 2).length,
    windows: windows.length,
    blockedPct: pct((100 * empty) / attempts),
    fee,
  });
}
for (const seed of [17, 42, 123]) {
  run("existing", 10, 2, 1000, seed);
  run("quiet", 2, 2, 1000, seed);
  run("growth", 10, 50, 1000, seed);
  run("launch", 10, 2, 0, seed);
}
