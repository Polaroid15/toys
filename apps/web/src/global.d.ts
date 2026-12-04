/** Минимальная типизация Telegram WebApp (полная — через @telegram-apps/sdk в Этапе 1). */
interface TelegramWebApp {
  ready(): void;
  expand(): void;
  initData: string;
  colorScheme: "light" | "dark";
  HapticFeedback: {
    impactOccurred(style: "light" | "medium" | "heavy"): void;
    notificationOccurred(type: "error" | "success" | "warning"): void;
  };
}

interface Window {
  Telegram?: {
    WebApp: TelegramWebApp;
  };
}
