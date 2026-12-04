import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().default("postgres://toys:toys@localhost:5432/toys"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  TEMPORAL_ADDRESS: z.string().default("localhost:7233"),
  JWT_SECRET: z.string().default("dev-secret-change-me"),
  /** Без токена бота /auth/telegram вернёт 503; в dev работает ALLOW_DEV_AUTH. */
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  /** Свежесть initData в секундах. */
  TELEGRAM_AUTH_MAX_AGE_SEC: z.coerce.number().int().positive().default(86400),
  /** Telegram-ID админов через запятую. */
  ADMIN_TELEGRAM_IDS: z
    .string()
    .default("")
    .transform((s) =>
      s
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x.length > 0)
        .map((x) => BigInt(x)),
    ),
  /** Секрет вебхука Telegram-платежей (prod). */
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  /** Dev-вход без Telegram: только при NODE_ENV=development. */
  ALLOW_DEV_AUTH: z
    .string()
    .default("false")
    .transform((s) => s === "true"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid env:", parsed.error.issues);
  process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof Env>;

export function isAdminTelegramId(telegramId: bigint): boolean {
  return env.ADMIN_TELEGRAM_IDS.includes(telegramId);
}
