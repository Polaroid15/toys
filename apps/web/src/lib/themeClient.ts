import type { Theme } from "@toys/shared";

/**
 * Темы (docs/05): светлая Aqua Splash — база; тёмная — разблокируемая награда
 * (10 раундов, toggle в Профиле); ивентовая тема перекрывает обе.
 */
const LIGHT_PALETTE: Theme["palette"] = {
  brand: "#2fa8b5",
  background: "#eef9fa",
  surface: "#13262a",
  text: "#17323a",
};

const DARK_PALETTE: Theme["palette"] = {
  brand: "#4fb8c4",
  background: "#0d1b1e",
  surface: "#13262a",
  text: "#e8f4f5",
};

const LIGHT_BODY_GRADIENT =
  "radial-gradient(1200px 500px at 80% -10%, rgba(79, 184, 196, 0.16), transparent 60%)," +
  "radial-gradient(900px 420px at -10% 20%, rgba(255, 194, 75, 0.12), transparent 60%)," +
  "linear-gradient(180deg, #f4fcfd 0%, #e9f6f8 100%)";

const DARK_BODY_GRADIENT =
  "radial-gradient(1000px 460px at 82% -8%, rgba(79, 184, 196, 0.14), transparent 60%)," +
  "radial-gradient(800px 400px at -8% 18%, rgba(255, 138, 92, 0.08), transparent 55%)," +
  "linear-gradient(180deg, #0a1418 0%, #0d1b1e 100%)";

export const DARK_THEME_UNLOCK_ROUNDS = 10;

export function isDarkThemeEnabled(): boolean {
  return localStorage.getItem("theme_dark") === "1";
}

export function setDarkThemeEnabled(on: boolean): void {
  localStorage.setItem("theme_dark", on ? "1" : "0");
  applyCurrentTheme();
}

/** Применить текущую тему: ивентовая (если активна) → тёмная (если включена) → светлая. */
export function applyCurrentTheme(eventTheme?: Theme | null): void {
  if (eventTheme) {
    applyPalette(eventTheme.palette);
    setBodyGradient(darkGradientIf(eventTheme.palette));
    return;
  }
  if (isDarkThemeEnabled()) {
    applyPalette(DARK_PALETTE);
    setBodyGradient(DARK_BODY_GRADIENT);
    return;
  }
  applyPalette(LIGHT_PALETTE);
  setBodyGradient(LIGHT_BODY_GRADIENT);
}

function darkGradientIf(p: Theme["palette"]): string {
  const bg = (p.background ?? "").toLowerCase();
  return parseInt(bg.slice(1, 3), 16) < 64 ? DARK_BODY_GRADIENT : LIGHT_BODY_GRADIENT;
}

function setBodyGradient(gradient: string): void {
  document.body.style.background = gradient;
}

/** Применение темы (docs/05, слои): ивентовая поверх дефолтной через CSS-переменные. */
function applyPalette(p: Theme["palette"]): void {
  const root = document.documentElement;
  if (p.brand) root.style.setProperty("--color-brand", p.brand);
  if (p.background) root.style.setProperty("--color-bg", p.background);
  if (p.surface) root.style.setProperty("--color-surface", p.surface);
  if (p.text) root.style.setProperty("--color-text", p.text);
  root.style.setProperty("--color-surface-raised", mix(p.surface ?? "#13262A", "#ffffff", 0.08));
}

function mix(a: string, b: string, ratio: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) {
    return a;
  }
  const c = pa.map((v, i) => Math.round(v * (1 - ratio) + (pb[i] ?? 0) * ratio));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) {
    return null;
  }
  const n = parseInt(m[1] ?? "0", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
