import { expect, it } from "vitest";
import { achievements } from "./achievements.js";

const toy = {
  id: 1,
  slug: "fruits",
  title: "Яблоко",
  image: "",
  track: "Фрукты",
  finishes: 0,
  appearances: 1,
  best: null,
  last: null,
  favorite: false,
};

it("отличает собранные карточки от призовых финишей", () => {
  const [tour, fan, album] = achievements([
    toy,
    { ...toy, id: 2, appearances: 10, finishes: 7 },
    { ...toy, id: 3, appearances: 0 },
  ]);
  expect(tour.count).toBe(0);
  expect(fan.count).toBe(7);
  expect(fan.href).toBe("#/game/fruits");
  expect(album.count).toBe(2);
});

it("засчитывает три разных призёра по каждой трассе и учитывает прошлые финиши", () => {
  const items = Array.from({ length: 50 }, (_, id) => ({
    ...toy,
    id: id + 1,
    slug: String(id % 5),
    finishes: id < 15 ? 1 : 0,
  }));
  expect(achievements(items.slice(0, 14))[0].count).toBe(4);
  const [tour, fan, album] = achievements(items);
  expect(tour.count).toBe(tour.goal);
  expect(album.count).toBe(album.goal);
  expect(fan.count).toBe(1);
});

it("не начисляет значки без истории", () => {
  expect(achievements([]).every((a) => a.count === 0)).toBe(true);
});
