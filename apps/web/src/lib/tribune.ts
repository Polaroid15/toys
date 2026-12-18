import { Party } from "@toys/shared";

export function readInvitation(hash: string, start: string): Party | null {
  const match =
    /^#\/party\/([a-z0-9-]+)\/([A-F0-9]{12})$/.exec(hash) ??
    /^party_([a-z0-9-]+)_([A-F0-9]{12})$/.exec(start);
  if (!match) return null;
  const parsed = Party.safeParse({ slug: match[1], code: match[2] });
  return parsed.success ? parsed.data : null;
}
export function inviteLink(origin: string, slug: string, code: string, app: string) {
  const p = Party.parse({ slug, code });
  return /^https:\/\/t\.me\/[a-zA-Z0-9_]+(\/[a-zA-Z0-9_]+)?$/.test(app)
    ? `${app}?startapp=party_${p.slug}_${p.code}`
    : `${origin}/#/party/${p.slug}/${p.code}`;
}
export let invitation: Party | null = null;
export function clearInvitation() {
  invitation = null;
}
export function checkInvitation(initial = false) {
  const params = new URLSearchParams(location.search);
  const init = new URLSearchParams(
    window.Telegram?.WebApp?.initData ?? params.get("tgWebAppData") ?? "",
  );
  const start = initial ? (params.get("tgWebAppStartParam") ?? init.get("start_param") ?? "") : "";
  const value = readInvitation(location.hash, start);
  if (!value) return;
  invitation = value;
  history.replaceState(null, "", "#/game/" + value.slug);
  if (!initial) window.dispatchEvent(new Event("tribune-invite"));
}
export function avatar(id: string) {
  const names = ["Кот", "Панда", "Лис", "Зайка", "Жаба", "Пингвин", "Медведь", "Сова"];
  const paints = ["#87ded2", "#ffb18e", "#bfb0fb", "#ffcb59", "#c3df80", "#ff9fbc"];
  const n = Number.parseInt(id.slice(0, 6), 16);
  return {
    label: names[n % names.length] + " " + id.slice(-3).toUpperCase(),
    paint: paints[n % paints.length],
    icon: (n % names.length) + 1,
  };
}
