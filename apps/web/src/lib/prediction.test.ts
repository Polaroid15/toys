import { expect, it } from "vitest";
import { canPredict, predictedToy, predictionResult } from "./prediction.js";

const race = {
  roundId: 31,
  state: "running" as const,
  currentIteration: 5,
  iterationsCount: 10,
  toys: [
    { id: 8, title: "Звон", isWin: true },
    { id: 9, title: "Снег", isWin: false },
    { id: 10, title: "Ёлка", isWin: true },
  ],
};
const pick = { roundId: race.roundId, toyId: 10 };

it("принимает только первый прогноз по ходу гонки до последнего этапа", () => {
  expect(canPredict(race, false)).toBe(true);
  expect(canPredict(race, true)).toBe(false);
  expect(canPredict({ ...race, state: "choosing" }, false)).toBe(false);
  expect(canPredict({ ...race, currentIteration: 10 }, false)).toBe(false);
  expect(canPredict({ ...race, state: "finished" }, false)).toBe(false);
});
it("не переносит выбор между гонками с одинаковыми фишками", () => {
  expect(predictedToy(race, pick)?.id).toBe(10);
  expect(predictedToy({ ...race, roundId: 32 }, pick)).toBeUndefined();
  expect(predictedToy(race, { ...pick, toyId: 21 })).toBeUndefined();
});
it("ждёт финиша и учитывает всех призёров, а не только первого", () => {
  expect(predictionResult(race, pick)).toBeUndefined();
  const finished = { ...race, state: "finished" as const };
  expect(predictionResult(finished, pick)).toEqual({ title: "Ёлка", hit: true });
  expect(predictionResult(finished, { ...pick, toyId: 9 })).toEqual({ title: "Снег", hit: false });
  expect(predictionResult(finished)).toBeUndefined();
});
