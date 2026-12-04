import { z } from "zod";

/** Состояния раунда (совпадает с Round.state в БД). */
export const RoundState = z.enum(["betting", "running", "finished"]);
export type RoundState = z.infer<typeof RoundState>;

/** Причина начисления очков (PointsEntry.reason). */
export const PointsReason = z.enum(["participation", "win"]);
export type PointsReason = z.infer<typeof PointsReason>;

/** Тема оформления: базовый слой варианта, ивентовый слой перекрывает. */
export const ThemeSchema = z.object({
  palette: z.object({
    brand: z.string(),
    background: z.string(),
    surface: z.string(),
    text: z.string(),
  }),
  assets: z.record(z.string(), z.string()),
  texts: z.record(z.string(), z.string()),
});
export type Theme = z.infer<typeof ThemeSchema>;

export const ThemeResponse = z.object({
  activeEvent: z.string().nullable(),
  theme: ThemeSchema,
});
export type ThemeResponse = z.infer<typeof ThemeResponse>;

export const HealthResponse = z.object({
  status: z.enum(["ok", "degraded"]),
  checks: z.record(z.string(), z.string()),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** Дефолтная тема Этапа 0: Pantone 14-4812 Aqua Splash (sRGB-приближение). */
export const DEFAULT_THEME: Theme = {
  palette: {
    brand: "#4FB8C4",
    background: "#0D1B1E",
    surface: "#13262A",
    text: "#E8F4F5",
  },
  assets: {},
  texts: {},
};

export const ErrorViewModel = z.object({
  code: z.string(),
  message: z.string(),
});
export type ErrorViewModel = z.infer<typeof ErrorViewModel>;
