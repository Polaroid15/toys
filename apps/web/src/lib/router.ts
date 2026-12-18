/** Минимальный hash-роутер: /game | /game/<slug> | /album/<slug> | /leaderboard | /shop | /profile */

export type Route =
  | { page: "game" }
  | { page: "game-detail"; slug: string }
  | { page: "album"; slug: string }
  | { page: "rewards" }
  | { page: "leaderboard" }
  | { page: "shop" }
  | { page: "profile" }
  | { page: "referrals" };

const TABS = ["game", "rewards", "leaderboard", "shop", "profile"];

export function parseHash(): Route {
  const parts = window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const head = parts[0] ?? "game";
  if (head === "game" && parts[1]) {
    return { page: "game-detail", slug: parts[1] };
  }
  if (head === "album") return { page: "album", slug: parts[1] ?? "" };
  if (head === "profile" && parts[1] === "referrals") {
    return { page: "referrals" };
  }
  if ((TABS as string[]).includes(head)) {
    return { page: head as Exclude<Route["page"], "game-detail" | "album"> };
  }
  return { page: "game" };
}

export function navigate(path: string): void {
  window.location.hash = path.startsWith("#") ? path : `#/${path.replace(/^\//, "")}`;
}

export function onRouteChange(cb: (route: Route) => void): () => void {
  const handler = () => cb(parseHash());
  window.addEventListener("hashchange", handler);
  return () => window.removeEventListener("hashchange", handler);
}

/** Активный таб для подсветки в tab bar. */
export function tabOf(route: Route): "game" | "rewards" | "leaderboard" | "shop" | "profile" {
  if (route.page === "game-detail" || route.page === "album") {
    return "game";
  }
  if (route.page === "rewards") {
    return "rewards";
  }
  if (route.page === "referrals") {
    return "profile";
  }
  return route.page;
}
