/** Минимальный hash-роутер Этапа 0. Реальные вложенные экраны — Этап 1+. */

export type Route = "game" | "leaderboard" | "shop" | "profile";

const ROUTES: Route[] = ["game", "leaderboard", "shop", "profile"];

export function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "").split("/")[0];
  return (ROUTES as string[]).includes(raw ?? "") ? (raw as Route) : "game";
}

export function navigate(route: Route): void {
  window.location.hash = `#/${route}`;
}

export function onRouteChange(cb: (route: Route) => void): () => void {
  const handler = () => cb(parseHash());
  window.addEventListener("hashchange", handler);
  return () => window.removeEventListener("hashchange", handler);
}
