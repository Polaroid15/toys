import type { AwardResult, ChoiceInput } from "./rounds.js";

export type EconomyDay = { volume: number; net: number; eligible: number; fees: number };
/** Одно правило для всех трасс. Только завершённые дни UTC, без данных игрока. */
export function nextFeeBps(days: EconomyDay[], previous = 500): number {
  const sum = days.slice(-30).reduce(
    (a, d) => ({
      volume: a.volume + d.volume,
      net: a.net + d.net,
      eligible: a.eligible + d.eligible,
      fees: a.fees + d.fees,
    }),
    { volume: 0, net: 0, eligible: 0, fees: 0 },
  );
  if (sum.eligible < 1000 || sum.volume === 0) return previous;
  // net — чистое изменение пользовательских остатков. Компенсируем среднюю
  // эмиссию и отклонение от цели, ограничивая дневной шаг и саму долю.
  const gap = sum.net + sum.volume * 0.015;
  if (Math.abs(gap) <= sum.volume * 0.0025) return previous;
  // Разовая раздача не должна завышать долю на все оставшиеся дни окна.
  // Ограничиваем рост прогнозом по типичному дню. Сам отчёт включает все операции.
  const typical = days
    .slice(-30)
    .filter((d) => d.eligible >= 1000)
    .map((d) => (10000 * (d.fees + d.net + 0.015 * d.volume)) / d.eligible)
    .sort((a, b) => a - b);
  const ceiling =
    typical.length >= 5 && gap > sum.volume * 0.05
      ? (typical[Math.floor(typical.length / 2)] ?? 800)
      : 800;
  const desired = Math.round(Math.min(ceiling, (10000 * (sum.fees + gap * 1.5)) / sum.eligible));
  return Math.max(0, previous - 100, Math.min(800, previous + 100, desired));
}

/** Целочисленное деление методом наибольших остатков. */
function divide(total: number, weights: number[]) {
  const base = weights.reduce((sum, w) => sum + BigInt(w), 0n);
  const rows = weights.map((w, index) => {
    const n = BigInt(w) * BigInt(total);
    return { index, value: Number(n / base), rest: n % base };
  });
  const remaining = total - rows.reduce((s, r) => s + r.value, 0);
  const ordered = [...rows].sort((a, b) =>
    a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1,
  );
  for (const row of ordered.slice(0, remaining)) row.value++;
  return rows.map((row) => row.value);
}

/** Версия 2. Только реальные участники. Сначала доли фишек, затем игроков,
 * затем записей, чтобы разбиение суммы не давало дополнительных кэпсов. */
export function settleAlpha(choices: ChoiceInput[], winners: number[], rtpBps: number) {
  const fund = choices.reduce((s, c) => s + c.amount, 0);
  if (
    !Number.isSafeInteger(fund) ||
    choices.some((c) => !Number.isSafeInteger(c.amount) || c.amount <= 0) ||
    !Number.isInteger(rtpBps) ||
    rtpBps < 0 ||
    rtpBps > 10000
  )
    throw Error("invalid fund");
  const groups = [...new Set(winners)]
    .map((id) => choices.filter((c) => c.toyId === id))
    .filter((g) => g.length);
  const awards: AwardResult[] = choices.map((c) => ({
    choiceId: c.choiceId,
    customerId: c.customerId,
    award: groups.length ? 0 : c.amount,
    isWin: false,
    isRefund: !groups.length,
  }));
  if (!groups.length) return { fund, platformShare: 0, awards };
  const platformShare = Number((BigInt(fund) * BigInt(10000 - rtpBps) + 5000n) / 10000n);
  const available = fund - platformShare;
  const refundPool = Number((BigInt(available) * 7n) / 10n);
  const parts = divide(
    available - refundPool,
    groups.map(() => 1),
  );
  const byId = new Map(awards.map((a) => [a.choiceId, a]));
  function distribute(list: ChoiceInput[], total: number, prize: boolean) {
    const players = new Map<string, ChoiceInput[]>();
    for (const c of [...list].sort((a, b) => a.choiceId - b.choiceId)) {
      const rows = players.get(c.customerId) ?? [];
      rows.push(c);
      players.set(c.customerId, rows);
    }
    const rows = [...players.values()];
    const sums = divide(
      total,
      rows.map((r) => r.reduce((s, c) => s + c.amount, 0)),
    );
    rows.forEach((items, j) => {
      const amounts = divide(
        sums[j] ?? 0,
        items.map((c) => c.amount),
      );
      items.forEach((c, k) => {
        const a = byId.get(c.choiceId);
        if (!a) throw Error("unknown choice");
        const amount = amounts[k] ?? 0;
        if (prize) a.isWin = true;
        else a.returnAmount = amount;
        a.award += amount;
      });
    });
  }
  distribute(choices, refundPool, false);
  for (const [i, g] of groups.entries()) distribute(g, parts[i] ?? 0, true);
  return { fund, platformShare, awards };
}
