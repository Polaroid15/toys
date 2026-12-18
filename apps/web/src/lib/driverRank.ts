export const steps = [1, 2, 3, 5, 8, 13] as const;
export const series = ["Колесо", "Спидометр", "Шлем", "Руль", "Спорткары", "Кубок"] as const;
export const bodies = ["Родстер", "Купе", "Фастбэк", "Спайдер", "Суперкар", "Гиперкар"] as const;
export const carSeries = series.indexOf("Спорткары");
export const finishes = ["Сталь", "Медь", "Бирюза", "Аметист", "Золото", "Алмаз"] as const;
const span = steps.reduce<number>((sum, step) => sum + step, 0);
export const circuit = span * series.length;

export function thresholds(lap: number, group: number) {
  let target = lap * circuit + group * span;
  return steps.map((step) => (target += step));
}

export function rankAt(races: number) {
  const count = Math.max(0, Math.floor(races));
  const lap = Math.floor(count / circuit);
  const position = count % circuit;
  const group = Math.floor(position / span);
  const start = count - (position % span);
  const levels = thresholds(lap, group);
  const stage = levels.filter((level) => level <= count).length;
  const from = levels[stage - 1] ?? start;
  const to = levels[stage] ?? start + span;
  // На границе серии последняя эмблема остаётся до первой гонки новой серии.
  const level = group * steps.length + stage;
  const index = count === 0 ? -1 : (level || series.length * steps.length) - 1;
  return {
    lap,
    group,
    levels,
    stage,
    from,
    to,
    icon: Math.floor(index / steps.length),
    finish: index % steps.length,
    number: lap * series.length * steps.length + level,
  };
}
