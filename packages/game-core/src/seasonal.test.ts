import { describe, expect, it } from "vitest";
import { isEventActive, isFeatureActive, mergeTheme } from "./seasonal.js";

describe("mergeTheme", () => {
  const base = {
    palette: { brand: "#4FB8C4", background: "#0D1B1E", surface: "#13262A", text: "#E8F4F5" },
    assets: { logo: "a.svg" },
    texts: { greeting: "Привет" },
  };

  it("ивентовый слой перекрывает палитру по ключам", () => {
    const merged = mergeTheme(base, { palette: { brand: "#FF0000" } });
    expect(merged.palette?.brand).toBe("#FF0000");
    expect(merged.palette?.background).toBe("#0D1B1E");
  });

  it("assets и texts сливаются, не заменяются", () => {
    const merged = mergeTheme(base, { assets: { gift: "gift.svg" }, texts: { bye: "Пока" } });
    expect(merged.assets?.logo).toBe("a.svg");
    expect(merged.assets?.gift).toBe("gift.svg");
    expect(merged.texts?.greeting).toBe("Привет");
    expect(merged.texts?.bye).toBe("Пока");
  });

  it("пустые слои безопасны", () => {
    expect(mergeTheme(null, null)).toEqual({});
    expect(mergeTheme(base, null)).toEqual(base);
    expect(mergeTheme(null, { palette: { brand: "#fff" } })).toEqual({
      palette: { brand: "#fff" },
    });
  });
});

describe("isEventActive", () => {
  const window = { startsAt: 1000, endsAt: 2000, enabled: true };
  it("активно внутри окна", () => {
    expect(isEventActive(window, 1500)).toBe(true);
  });
  it("не активно до/после и при kill switch", () => {
    expect(isEventActive(window, 999)).toBe(false);
    expect(isEventActive(window, 2000)).toBe(false);
    expect(isEventActive({ ...window, enabled: false }, 1500)).toBe(false);
    expect(isEventActive(null, 1500)).toBe(false);
  });
});

describe("isFeatureActive", () => {
  const ev = { startsAt: 1000, endsAt: 2000, enabled: true };
  it("флаг включён + ивент активен + код совпал", () => {
    expect(
      isFeatureActive({
        flagEnabled: true,
        event: ev,
        requiredEventCode: "ny",
        activeEventCode: "ny",
        now: 1500,
      }),
    ).toBe(true);
  });
  it("kill switch флага глушит даже в окне", () => {
    expect(
      isFeatureActive({
        flagEnabled: false,
        event: ev,
        requiredEventCode: "ny",
        activeEventCode: "ny",
        now: 1500,
      }),
    ).toBe(false);
  });
  it("вне окна ивента фича выключена", () => {
    expect(
      isFeatureActive({
        flagEnabled: true,
        event: ev,
        requiredEventCode: "ny",
        activeEventCode: null,
        now: 2500,
      }),
    ).toBe(false);
  });
  it("фича без привязки к ивенту работает по флагу", () => {
    expect(
      isFeatureActive({
        flagEnabled: true,
        event: null,
        requiredEventCode: null,
        activeEventCode: null,
        now: 0,
      }),
    ).toBe(true);
  });
});
