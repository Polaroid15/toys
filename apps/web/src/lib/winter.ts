import type { RoundDto } from "@toys/shared";

// Смена оформления при открытии приложения, без изменений посреди гонки.
export const winter = Date.now() >= Date.UTC(2026, 11, 17) && Date.now() < Date.UTC(2027, 0, 16);
export const winterTitle = "Новогодний Олимп";
const costumes: Record<string, [string, string]> = {
  fire: ["Печенье", "cookie"],
  rainbow: ["Носок", "sock"],
  planet: ["Салют", "confetti"],
  meteor: ["Корона", "crown"],
  lightning: ["Подарок", "gift"],
  waves: ["Ёлка", "tree-evergreen"],
  sun: ["Звон", "bell"],
  wind: ["Снег", "snowflake"],
  "moon-stars": ["Звезда", "star"],
};

export function costume(url: string) {
  const key = /^\/content\/variants\/olymp\/([a-z-]+)\.svg$/.exec(url)?.[1];
  const pair = key && costumes[key];
  return pair ? { title: pair[0], imageUrl: "/winter/" + pair[1] + ".svg" } : null;
}
export function dressRound(round: RoundDto) {
  if (!winter || round.gameSlug !== "olymp") return round;
  return { ...round, toys: round.toys.map((toy) => ({ ...toy, ...costume(toy.imageUrl) })) };
}
