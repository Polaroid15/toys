import type { LeaderboardResponse, MeResponse, ThemeResponse } from "@toys/shared";
import { Album, GameDto, LocalGuestSession, MySupport, RoundDto, Saved } from "@toys/shared";
import { costume, dressRound, winter, winterTitle } from "./winter.js";

const BASE = import.meta.env.DEV ? "/api" : "";

const TOKEN_KEY = "toys_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.body ? { "content-type": "application/json" } : {}),
    ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}),
  };
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof body.code === "string" ? body.code : "error",
      typeof body.message === "string" ? body.message : res.statusText,
    );
  }
  return body as T;
}

function telegramInitData(): string | null {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get("tgWebAppData");
  if (fromQuery) {
    return fromQuery;
  }
  return window.Telegram?.WebApp?.initData || null;
}

let authPromise: Promise<void> | null = null;

/**
 * Auth bootstrap: initData → /auth/telegram; в браузере без Telegram —
 * dev-вход (работает только если api запущен с ALLOW_DEV_AUTH=true).
 */
export function ensureAuth(): Promise<void> {
  if (!authPromise) {
    authPromise = (async () => {
      if (getToken()) {
        try {
          await call<MeResponse>("/me");
          return;
        } catch (err) {
          if (!(err instanceof ApiError) || err.status !== 401) {
            throw err;
          }
          clearToken();
        }
      }
      const initData = telegramInitData();
      if (initData) {
        const res = await call<{ token: string }>("/auth/telegram", {
          method: "POST",
          body: JSON.stringify({ initData }),
        });
        setToken(res.token);
        return;
      }
      if (["localhost:3000", "127.0.0.1:3000"].includes(window.location.host)) {
        const session = LocalGuestSession.parse(
          await call<unknown>("/auth/local", { method: "POST", body: "{}" }),
        );
        setToken(session.token);
        return;
      }
      if (import.meta.env.DEV) {
        const name =
          localStorage.getItem("toys_dev_name") ?? `Player${Math.floor(Math.random() * 1000)}`;
        localStorage.setItem("toys_dev_name", name);
        const res = await call<{ token: string }>("/auth/dev", {
          method: "POST",
          body: JSON.stringify({ telegramUserId: hashCode(name), username: name }),
        });
        setToken(res.token);
        return;
      }
      throw new ApiError(401, "no_auth", "Открой игру через Telegram");
    })();
  }
  return authPromise;
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h) + 1_000_000;
}

// ---------- API ----------

export async function fetchMe(): Promise<MeResponse> {
  return call<MeResponse>("/me");
}

export async function fetchGames(): Promise<GameDto[]> {
  const res = await call<{ games: GameDto[] }>("/games");
  return GameDto.array()
    .parse(res.games)
    .map((game) =>
      winter && game.slug === "olymp"
        ? {
            ...game,
            title: winterTitle,
            previewToys: game.previewToys.map((url) => costume(url)?.imageUrl ?? url),
          }
        : game,
    );
}

export async function fetchActiveRound(slug: string): Promise<RoundDto | null> {
  const res = await call<{ round: RoundDto | null }>(`/games/${slug}/rounds/active`);
  const round = RoundDto.nullable().parse(res.round);
  return round && dressRound(round);
}

export type LegalStatus = { version: string; needAccept: boolean };

export async function fetchLegalStatus(): Promise<LegalStatus> {
  return call<LegalStatus>("/legal/status");
}

export async function acceptLegal(version: string): Promise<void> {
  await call("/legal/accept", { method: "POST", body: JSON.stringify({ version }) });
}

export type SurpriseStatus = { surpriseOn: boolean; claimedToday: boolean };

export async function fetchSurpriseStatus(): Promise<SurpriseStatus> {
  return call<SurpriseStatus>("/alpha/surprise");
}

export async function claimSurprise(): Promise<{ amount: number; balance: number }> {
  const res = await fetch(`${BASE}/alpha/surprise/claim`, {
    method: "POST",
    headers: { authorization: `Bearer ${getToken()}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, String(body.code ?? "error"), String(body.message ?? "ошибка"));
  }
  return body as { amount: number; balance: number };
}

export type QuestToday = {
  flagOn: boolean;
  goal: number;
  reward: number;
  made: number;
  claimed: boolean;
};

export async function fetchQuestToday(): Promise<QuestToday> {
  return call<QuestToday>("/quests/today");
}

export async function claimQuest(): Promise<{ amount: number; balance: number }> {
  const res = await fetch(`${BASE}/quests/claim`, {
    method: "POST",
    headers: { authorization: `Bearer ${getToken()}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, String(body.code ?? "error"), String(body.message ?? "ошибка"));
  }
  return body as { amount: number; balance: number };
}

export type ReviveStatus = {
  needRevive: boolean;
  streak: number;
  cost: number;
  affordable: boolean;
};

export async function fetchStreakReviveStatus(): Promise<ReviveStatus> {
  return call<ReviveStatus>("/streak/revive-status");
}

export async function reviveStreak(): Promise<{ streak: number; balance: number }> {
  const res = await fetch(`${BASE}/streak/revive`, {
    method: "POST",
    headers: { authorization: `Bearer ${getToken()}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, String(body.code ?? "error"), String(body.message ?? "ошибка"));
  }
  return body as { streak: number; balance: number };
}

export async function setReminders(enabled: boolean): Promise<void> {
  await call("/me/reminders", { method: "PATCH", body: JSON.stringify({ enabled }) });
}

export type AlphaStatus = {
  faucetOn: boolean;
  claimedToday: boolean;
  threshold: number;
  topUpTo: number;
  balance: number;
};

export async function fetchAlphaStatus(): Promise<AlphaStatus> {
  return call<AlphaStatus>("/alpha/status");
}

export async function claimAlphaStars(): Promise<{ amount: number; balance: number }> {
  const res = await fetch(`${BASE}/alpha/claim`, {
    method: "POST",
    headers: { authorization: `Bearer ${getToken()}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, String(body.code ?? "error"), String(body.message ?? "ошибка"));
  }
  return body as { amount: number; balance: number };
}

export type LastWinner = { title: string; imageUrl: string };

export async function fetchLastWinner(slug: string): Promise<LastWinner | null> {
  const res = await call<{ winner: LastWinner | null }>(`/games/${slug}/last-winner`);
  return winter && slug === "olymp" && res.winner
    ? { ...res.winner, ...costume(res.winner.imageUrl) }
    : res.winner;
}

export async function makeChoice(
  slug: string,
  input: {
    roundId: number;
    toyId: number;
    amount: number;
    insured?: boolean;
    idempotencyKey: string;
  },
): Promise<{ choiceId: number; balance: number; duplicate: boolean }> {
  return call(`/games/${slug}/choices`, { method: "POST", body: JSON.stringify(input) });
}

export async function fetchLeaderboard(
  period: "day" | "all" = "all",
): Promise<LeaderboardResponse> {
  return call<LeaderboardResponse>(`/leaderboard?period=${period}`);
}

export async function updateUsername(username: string): Promise<void> {
  await call("/me", { method: "PATCH", body: JSON.stringify({ username }) });
}

export type DailyRewardsStatus = {
  active: boolean;
  claimedToday?: boolean;
  streak?: number;
  nextAmount?: number;
  ladder?: number[];
};

export async function fetchDailyRewards(): Promise<DailyRewardsStatus> {
  return call<DailyRewardsStatus>("/daily-rewards");
}

export async function claimDailyReward(): Promise<{
  amount: number;
  streak: number;
  balance: number;
}> {
  return call("/daily-rewards/claim", { method: "POST" });
}

export async function claimSecondChance(input: {
  roundId: number;
}): Promise<{ amount: number; balance: number }> {
  return call("/second-chance/claim", { method: "POST", body: JSON.stringify(input) });
}

export type ReferralsInfo = {
  code: string | null;
  bonus: number;
  invited: { username: string | null; firstGameDone: boolean }[];
  activatedCount: number;
};

export async function fetchReferrals(): Promise<ReferralsInfo> {
  return call<ReferralsInfo>("/referrals");
}

export async function fetchTheme(): Promise<ThemeResponse> {
  return call<ThemeResponse>("/theme");
}

export type FeaturesActive = {
  gift: { active: boolean; eventCode: string | null; claimedToday: boolean; amount: number };
};

export async function fetchFeaturesActive(): Promise<FeaturesActive> {
  return call<FeaturesActive>("/features/active");
}

export async function claimGift(): Promise<{ amount: number; balance: number }> {
  return call("/gifts/claim", { method: "POST" });
}

export const fetchAlbum = async () =>
  Album.parse(await call<unknown>("/me/album")).map((item) => {
    if (!winter || item.slug !== "olymp") return item;
    const skin = costume(item.image);
    return {
      ...item,
      track: winterTitle,
      title: skin?.title ?? item.title,
      image: skin?.imageUrl ?? item.image,
    };
  });
export const fetchSupport = async (id: number) =>
  MySupport.parse(await call<unknown>(`/me/support/${id}`));
export const recordFinish = async (roundId: number) =>
  Saved.parse(
    await call<unknown>("/me/album", { method: "POST", body: JSON.stringify({ roundId }) }),
  );
export const favoriteToy = async (toyId: number) =>
  Saved.parse(
    await call<unknown>("/me/favorite", { method: "POST", body: JSON.stringify({ toyId }) }),
  );

import { AnalyticsChoice, AnalyticsHit, AnalyticsStatus, type ScreenEvent } from "@toys/shared";

let analyticsAllowed = false;
export async function readConsent() {
  analyticsAllowed = false;
  const status = AnalyticsStatus.parse(await call<unknown>("/me/analytics"));
  analyticsAllowed = status.enabled === true;
  return status.enabled;
}
export async function chooseAnalytics(enabled: boolean) {
  analyticsAllowed = false;
  const status = AnalyticsChoice.parse(
    await call<unknown>("/me/analytics", { method: "POST", body: JSON.stringify({ enabled }) }),
  );
  analyticsAllowed = status.enabled;
  return status.enabled;
}
export function countScreen(event: ScreenEvent) {
  if (!analyticsAllowed) return;
  void call<unknown>("/analytics/event", {
    method: "POST",
    body: JSON.stringify(AnalyticsHit.parse({ event })),
  })
    .then((value) => Saved.parse(value))
    .catch(() => {});
}
