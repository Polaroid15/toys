// Только частоты выхода на трассу. Состав и веса будущих паков задаются отдельно.
const extras = [30, 30, 15, 5];
const series = new Map([
  ["olymp", { lanes: 5, common: 5, extras }],
  ["animals", { lanes: 5, common: 8, extras }],
  ["fruits", { lanes: 8, common: 8, extras }],
  ["shapes", { lanes: 8, common: 8, extras }],
  ["neuralogo", { lanes: 6, common: 6, extras: [27.5, 27.5, 5] }],
]);

type Card = { cardNumber: number | null };
export function raceRates(slug: string, pool: Card[], take: number) {
  const rules = series.get(slug);
  if (!rules || take !== rules.lanes || pool.length !== rules.common + rules.extras.length)
    return null;
  const numbers = new Set(pool.map((t) => t.cardNumber));
  if (!pool.every((_, i) => numbers.has(i + 1))) return null;
  const base = (take * 100 - rules.extras.reduce((a, b) => a + b, 0)) / rules.common;
  return {
    common: rules.common,
    rates: [...Array<number>(rules.common).fill(base), ...rules.extras],
  };
}

function shuffle<T>(list: T[], random: () => number) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = list[i],
      b = list[j];
    if (a !== undefined && b !== undefined) {
      list[i] = b;
      list[j] = a;
    }
  }
  return list;
}

export function drawRace<T extends Card>(
  slug: string,
  pool: T[],
  take: number,
  random: () => number,
) {
  const rules = raceRates(slug, pool, take);
  if (!rules) return { board: shuffle([...pool], random).slice(0, take), standard: false };
  // Редкие фишки проходят независимый отбор. Остальные места равновероятны.
  const special: T[] = [],
    common: T[] = [];
  for (const toy of pool) {
    const number = toy.cardNumber ?? 0;
    if (number <= rules.common) common.push(toy);
    else if (random() * 100 < (rules.rates[number - 1] ?? 0)) special.push(toy);
  }
  const board = special.concat(shuffle(common, random).slice(0, take - special.length));
  return { board: shuffle(board, random), standard: true };
}
