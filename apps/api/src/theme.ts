import { isEventActive, mergeTheme } from "@toys/game-core";
import type { Theme } from "@toys/shared";
import { DEFAULT_THEME } from "@toys/shared";
import type { Db } from "@toys/store";
import { seasonalEvents } from "@toys/store";
import { and, desc, eq, gte, lte } from "drizzle-orm";

export type ActiveEvent = { code: string; title: string };

export type ResolvedTheme = {
  activeEvent: ActiveEvent | null;
  theme: Theme;
};

const CACHE_TTL_MS = 15_000;
let cache: { at: number; value: ResolvedTheme } | null = null;

/** Активный ивент: is_enabled + окно (docs/02). Читается с кэшем 15 s. */
export async function getActiveEvent(
  db: Db,
): Promise<(ActiveEvent & { window: { startsAt: Date; endsAt: Date } }) | null> {
  const now = new Date();
  const rows = await db
    .select()
    .from(seasonalEvents)
    .where(
      and(
        eq(seasonalEvents.isEnabled, true),
        lte(seasonalEvents.startsAt, now),
        gte(seasonalEvents.endsAt, now),
      ),
    )
    .orderBy(desc(seasonalEvents.startsAt))
    .limit(1);
  const ev = rows[0];
  if (!ev) {
    return null;
  }
  return { code: ev.code, title: ev.title, window: { startsAt: ev.startsAt, endsAt: ev.endsAt } };
}

export async function resolveTheme(db: Db): Promise<ResolvedTheme> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.value;
  }
  const active = await getActiveEvent(db);
  let value: ResolvedTheme;
  if (!active) {
    value = { activeEvent: null, theme: DEFAULT_THEME };
  } else {
    const rows = await db
      .select({ theme: seasonalEvents.theme })
      .from(seasonalEvents)
      .where(eq(seasonalEvents.code, active.code))
      .limit(1);
    const theme = mergeTheme(
      DEFAULT_THEME,
      (rows[0]?.theme as object | undefined) ?? null,
    ) as Theme;
    value = { activeEvent: { code: active.code, title: active.title }, theme };
  }
  cache = { at: Date.now(), value };
  return value;
}

export function invalidateThemeCache(): void {
  cache = null;
}

// re-export для маршрутов, которым нужен isEventActive
export { isEventActive };
