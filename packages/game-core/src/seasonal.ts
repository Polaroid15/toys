/**
 * Сезонная логика (docs/02, «Сезонный движок») — чистые функции без I/O:
 * слоение тем и проверка активности ивент-фич.
 */

export type ThemeLayer = {
  palette?: Partial<{ brand: string; background: string; surface: string; text: string }>;
  assets?: Record<string, string>;
  texts?: Record<string, string>;
};

/**
 * Слои тем (docs/05): Telegram (клиент) → вариант → ивент (перекрывает всё).
 * Слоение поверхностное: палитра по ключам, assets/texts сливаются.
 */
export function mergeTheme(base: ThemeLayer | null, overlay: ThemeLayer | null): ThemeLayer {
  if (!base) {
    return overlay ?? {};
  }
  if (!overlay) {
    return base;
  }
  return {
    palette: { ...base.palette, ...overlay.palette },
    assets: { ...base.assets, ...overlay.assets },
    texts: { ...base.texts, ...overlay.texts },
  };
}

export type EventWindow = {
  startsAt: number;
  endsAt: number;
  /** kill switch: флаг ивента (is_enabled) */
  enabled: boolean;
};

/** Ивент активен: включён и сейчас внутри окна. */
export function isEventActive(event: EventWindow | null, now: number): boolean {
  if (!event) {
    return false;
  }
  return event.enabled && now >= event.startsAt && now < event.endsAt;
}

/**
 * Ивент-фича активна (docs/02): флаг включён И окно ивента активно.
 * requiredEventCode сопоставляется с активным ивентом снаружи.
 */
export function isFeatureActive(args: {
  flagEnabled: boolean;
  event: EventWindow | null;
  requiredEventCode: string | null;
  activeEventCode: string | null;
  now: number;
}): boolean {
  if (!args.flagEnabled) {
    return false;
  }
  if (args.requiredEventCode === null) {
    return true; // фича вне ивентов — включена всегда по флагу
  }
  if (!isEventActive(args.event, args.now)) {
    return false;
  }
  return args.activeEventCode === args.requiredEventCode;
}
