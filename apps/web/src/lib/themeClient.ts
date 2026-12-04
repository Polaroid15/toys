import type { Theme } from "@toys/shared";

/** Применение темы (docs/05, слои): ивентовая поверх дефолтной через CSS-переменные. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  const p = theme.palette;
  if (p.brand) root.style.setProperty("--color-brand", p.brand);
  if (p.background) root.style.setProperty("--color-bg", p.background);
  if (p.surface) root.style.setProperty("--color-surface", p.surface);
  if (p.text) root.style.setProperty("--color-text", p.text);
  // surface-raised выводим из surface с осветлением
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
