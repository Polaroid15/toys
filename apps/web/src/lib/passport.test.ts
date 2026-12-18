import { afterEach, expect, it, vi } from "vitest";
import { hasStamp, stampFinish } from "./passport.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("отмечает только видимый финиш, один раз на трассу", () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
  });
  expect(stampFinish("animals", false)).toBe(false);
  expect(hasStamp("animals")).toBe(false);
  expect(stampFinish("animals", true)).toBe(true);
  expect(hasStamp("animals")).toBe(true);
  expect(stampFinish("animals", true)).toBe(false);
  expect(stampFinish("fruits", true)).toBe(true);
  expect(values.size).toBe(2);
});

it("не обещает печать, если хранилище заполнено", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {
      throw new Error("quota");
    },
  });
  expect(stampFinish("animals", true)).toBe(false);
});
