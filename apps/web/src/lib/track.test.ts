import { expect, it } from "vitest";
import { lanePosition } from "./track.js";

it("reserves the finish for confirmed winners, including ties", () => {
  const round = { iterationsCount: 10, currentIteration: 10, state: "running" as const };
  const toy = { points: 50, isWin: null };
  expect(lanePosition(round, toy, 0)).toBe(0);
  expect(lanePosition(round, toy, 50)).toBeLessThan(100);
  expect(lanePosition({ ...round, state: "finished" }, { ...toy, isWin: true }, 50)).toBe(100);
  expect(lanePosition({ ...round, state: "finished" }, { ...toy, isWin: false }, 50)).toBeLessThan(
    100,
  );
});

it("keeps momentum when a rival accelerates and respects the official tie-break", () => {
  const round = { iterationsCount: 10, currentIteration: 4, state: "running" as const };
  const racer = { points: 200, isWin: null };
  const start = lanePosition(round, racer, 210);
  expect(lanePosition({ ...round, currentIteration: 5 }, racer, 410)).toBeGreaterThan(start);
  expect(lanePosition(round, { ...racer, points: 210 }, 210)).toBeGreaterThan(start);
  expect(lanePosition({ ...round, state: "finished" }, { isWin: true, points: 0 }, 0)).toBe(100);
});

it("keeps the finish line clear until the server breaks a last-step tie", () => {
  const round = { iterationsCount: 10, currentIteration: 10, state: "running" as const };
  for (const score of [1, 200, 810, 2000]) {
    const racer = { points: score, isWin: null };
    const before = lanePosition(round, racer, score);
    const finish = { ...round, state: "finished" as const };
    const second = lanePosition(finish, { ...racer, isWin: false }, score);
    expect(second).toBeGreaterThanOrEqual(before);
    expect(second).toBeLessThan(90);
    expect(lanePosition(finish, { ...racer, isWin: true }, score)).toBe(100);
  }
});
