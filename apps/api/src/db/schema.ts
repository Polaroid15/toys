import {
  bigint,
  bigserial,
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/** Игроки (Telegram). Минимальный набор для Этапа 0. */
export const customers = pgTable(
  "customer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    telegramUserId: bigint("telegram_user_id", { mode: "bigint" }).notNull(),
    username: varchar("username", { length: 100 }),
    isBot: boolean("is_bot").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customer_telegram_uidx").on(t.telegramUserId)],
);

/** Варианты игры («борды»). */
export const games = pgTable(
  "game",
  {
    id: text("id").primaryKey(),
    slug: varchar("slug", { length: 50 }).notNull(),
    title: varchar("title", { length: 100 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    theme: jsonb("theme"),
    config: jsonb("config"),
  },
  (t) => [uniqueIndex("game_slug_uidx").on(t.slug)],
);

/** Очки для лидерборда (append-only). */
export const pointsEntries = pgTable(
  "points_entry",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id),
    roundId: bigint("round_id", { mode: "number" }),
    points: bigint("points", { mode: "number" }).notNull(),
    reason: varchar("reason", { length: 20 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("points_entry_customer_idx").on(t.customerId)],
);
