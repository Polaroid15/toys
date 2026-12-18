import type { Album } from "@toys/shared";

export function achievements(items: Album) {
  const podiums = new Map<string, number>();
  let owned = 0;
  let favorite: Album[number] | undefined;
  for (const item of items) {
    if ((item.appearances ?? item.finishes) > 0) owned++;
    if (item.finishes > (favorite?.finishes ?? 0)) favorite = item;
    podiums.set(item.slug, (podiums.get(item.slug) ?? 0) + Number(item.finishes > 0));
  }
  const tracks = [...podiums].filter(([, n]) => n >= 3).length;
  const next = [...podiums].filter(([, n]) => n < 3).sort((a, b) => b[1] - a[1])[0];
  return [
    {
      id: "tour",
      name: "Гранд-тур",
      goal: 5,
      count: tracks,
      task: "Досмотри гонки на 5 трассах. На каждой нужны 3 разных призёра.",
      href: next ? `#/game/${next[0]}` : "#/game",
      action: "К гонке",
    },
    {
      id: "fan",
      name: "Верный фанат",
      goal: 7,
      count: favorite?.finishes ?? 0,
      task:
        "Досмотри 7 гонок, в которых одна и та же фишка попала в призы." +
        (favorite ? ` Твой лидер — «${favorite.title}».` : ""),
      href: favorite ? `#/game/${favorite.slug}` : "#/game",
      action: "К гонке",
    },
    {
      id: "album",
      name: "Золотой альбом",
      goal: 50,
      count: owned,
      task: "Собери 50 разных карточек. Повторы не считаются.",
      href: "#/album",
      action: "В альбом",
    },
  ] as const;
}
