/**
 * Telegram Mini App интеграция, Этап 0 — минимальная и безопасная:
 * в обычном браузере всё работает как заглушка.
 */

function webApp(): TelegramWebApp | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.Telegram?.WebApp ?? null;
}

export function isTelegram(): boolean {
  return webApp() !== null;
}

export function initTelegram(): void {
  const app = webApp();
  if (!app) {
    return;
  }
  app.ready();
  app.expand();
}

export function hapticLight(): void {
  webApp()?.HapticFeedback.impactOccurred("light");
}
