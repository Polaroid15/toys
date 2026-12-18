import {
  bigint,
  bigserial,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/** Игроки (Telegram). */
export const customers = pgTable(
  "customer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    telegramUserId: bigint("telegram_user_id", { mode: "bigint" }).notNull(),
    /** Отображаемое имя (меняется свободно; Telegram-данные хранятся отдельно). */
    username: varchar("username", { length: 100 }),
    isBot: boolean("is_bot").notNull().default(false),
    referralCode: varchar("referral_code", { length: 30 }),
    referredBy: uuid("referred_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

    // Полный профиль из Telegram initData (docs/02, «Авторизация»)
    tgFirstName: varchar("tg_first_name", { length: 100 }),
    tgLastName: varchar("tg_last_name", { length: 100 }),
    tgUsername: varchar("tg_username", { length: 100 }),
    tgLanguageCode: varchar("tg_language_code", { length: 16 }),
    tgPhotoUrl: text("tg_photo_url"),
    tgIsPremium: boolean("tg_is_premium"),
    tgRaw: jsonb("tg_raw"),
    tgAuthDate: timestamp("tg_auth_date", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),

    // Геолокация — по явному согласию пользователя (если выдана)
    locationLat: doublePrecision("location_lat"),
    locationLon: doublePrecision("location_lon"),
    locationAccuracyM: doublePrecision("location_accuracy_m"),
    locationSource: varchar("location_source", { length: 20 }),
    locationAt: timestamp("location_at", { withTimezone: true }),

    // Юридическое: акцепт соглашения (docs/legal/terms-ru.md), версия и время
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    termsVersion: varchar("terms_version", { length: 20 }),

    // Напоминания ботом — opt-in (Профиль)
    remindersEnabled: boolean("reminders_enabled").notNull().default(false),
    remindersLastSent: date("reminders_last_sent"),

    // Антифрод: последний IP (cf-connecting-ip за туннелем)
    lastIp: varchar("last_ip", { length: 64 }),
  },
  (t) => [uniqueIndex("customer_telegram_uidx").on(t.telegramUserId)],
);

/** Баланс в минорных единицах (Stars — целые). */
export const userBalances = pgTable(
  "user_balance",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    currencyId: integer("currency_id").notNull().default(1),
    balance: bigint("balance", { mode: "bigint" }).notNull().default(0n),
  },
  (t) => [uniqueIndex("user_balance_customer_uidx").on(t.customerId, t.currencyId)],
);

/** Журнал операций (append-only, источник истины по движениям денег). */
export const ledgerEntries = pgTable(
  "ledger_entry",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    /** signed: + зачисление, − списание */
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    balanceAfter: bigint("balance_after", { mode: "bigint" }).notNull(),
    kind: varchar("kind", { length: 20 }).notNull(),
    sourceType: varchar("source_type", { length: 50 }),
    sourceId: jsonb("source_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ledger_entry_customer_idx").on(t.customerId, t.createdAt),
    index("ledger_entry_kind_idx").on(t.kind),
  ],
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
    previewImage: text("preview_image"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("game_slug_uidx").on(t.slug)],
);

/** Маскоты варианта. */
export const toys = pgTable(
  "toy",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id),
    title: varchar("title", { length: 100 }).notNull(),
    cardNumber: integer("card_number"),
    imageUrl: text("image_url").notNull(),
    isAvailable: boolean("is_available").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("toy_game_idx").on(t.gameId),
    uniqueIndex("toy_card_number_idx").on(t.gameId, t.cardNumber),
  ],
);

/** Раунды. config — снапшот на момент старта (детерминизм воркфлоу). */
export const rounds = pgTable(
  "round",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id),
    state: varchar("state", { length: 20 }).notNull().default("choosing"),
    choiceEndTime: timestamp("choice_end_time", { withTimezone: true }).notNull(),
    iterationsCount: integer("iterations_count").notNull(),
    currentIteration: integer("current_iteration").notNull().default(0),
    workflowId: varchar("workflow_id", { length: 100 }),
    config: jsonb("config").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("round_game_state_idx").on(t.gameId, t.state),
    index("round_game_id_idx").on(t.gameId, t.id),
  ],
);

/** Участники раунда — игрушки с накопленными очками и ставками. */
export const roundToys = pgTable(
  "round_toy",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    roundId: bigint("round_id", { mode: "number" })
      .notNull()
      .references(() => rounds.id),
    toyId: bigint("toy_id", { mode: "number" })
      .notNull()
      .references(() => toys.id),
    orderNumber: integer("order_number").notNull(),
    points: integer("points").notNull().default(0),
    totalChoice: bigint("total_choice", { mode: "bigint" }).notNull().default(0n),
    usersCount: integer("users_count").notNull().default(0),
    isWin: boolean("is_win"),
  },
  (t) => [index("round_toy_round_idx").on(t.roundId)],
);

/** Выбор игрока в раунде. Идемпотентность по idempotency_key (уникальный индекс). */
export const choices = pgTable(
  "choice",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id),
    roundId: bigint("round_id", { mode: "number" })
      .notNull()
      .references(() => rounds.id),
    toyId: bigint("toy_id", { mode: "number" })
      .notNull()
      .references(() => toys.id),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    awardAmount: bigint("award_amount", { mode: "bigint" }),
    isWin: boolean("is_win"),
    idempotencyKey: uuid("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Страховка ставки (+20% при списании; проигрыш → возврат 50%) */
    insured: boolean("insured").notNull().default(false),
  },
  (t) => [
    uniqueIndex("choice_idempotency_uidx").on(t.idempotencyKey),
    index("choice_round_idx").on(t.roundId),
    index("choice_spectator_idx").on(t.roundId, t.customerId),
    index("choice_customer_idx").on(t.customerId),
  ],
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
    points: integer("points").notNull(),
    reason: varchar("reason", { length: 20 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("points_entry_customer_idx").on(t.customerId)],
);

/** Сезонные ивенты (docs/02): окно + тема; is_enabled = kill switch. */
export const seasonalEvents = pgTable(
  "seasonal_event",
  {
    id: text("id").primaryKey(),
    code: varchar("code", { length: 50 }).notNull(),
    title: varchar("title", { length: 100 }).notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    theme: jsonb("theme"),
    isEnabled: boolean("is_enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("seasonal_event_code_uidx").on(t.code),
    index("seasonal_event_window_idx").on(t.startsAt, t.endsAt),
  ],
);

/** Фиче-флаги: kill switch для любой механики; payload — настройки. */
export const featureFlags = pgTable("feature_flag", {
  code: varchar("code", { length: 50 }).primaryKey(),
  isEnabled: boolean("is_enabled").notNull().default(false),
  payload: jsonb("payload"),
  requiredEventCode: varchar("required_event_code", { length: 50 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Кто забрал подарок сегодня (unique: клиент × ивент × день). */
export const customerGiftClaims = pgTable(
  "customer_gift_claim",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    eventCode: varchar("event_code", { length: 50 }).notNull(),
    claimedDay: text("claimed_day").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customer_gift_claim_uidx").on(t.customerId, t.eventCode, t.claimedDay)],
);

/** Платежи Telegram Stars (идемпотентность по charge_id). */
export const payments = pgTable(
  "payment",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    chargeId: varchar("charge_id", { length: 100 }).notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("paid"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("payment_charge_uidx").on(t.chargeId)],
);

/** «Второй шанс»: возврат части поддержки за неугаданный раунд (1 раз на раунд). */
export const customerSecondChance = pgTable(
  "customer_second_chance",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    roundId: bigint("round_id", { mode: "number" })
      .notNull()
      .references(() => rounds.id),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customer_second_chance_uidx").on(t.customerId, t.roundId)],
);

/** Ежедневные награды: лестница входов (уникально: игрок × день). */
export const customerDailyRewards = pgTable(
  "customer_daily_reward",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    claimedDay: text("claimed_day").notNull(),
    streak: integer("streak").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customer_daily_reward_uidx").on(t.customerId, t.claimedDay)],
);

/** Суточные метрики (Temporal Schedule каждый день 00:10 UTC). */
export const metricDaily = pgTable("metric_daily", {
  day: date("day").primaryKey(),
  dau: integer("dau").notNull().default(0),
  newPlayers: integer("new_players").notNull().default(0),
  choicesCount: integer("choices_count").notNull().default(0),
  starsIn: bigint("stars_in", { mode: "bigint" }).notNull().default(0n),
  starsOut: bigint("stars_out", { mode: "bigint" }).notNull().default(0n),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Настройки ботов-наполнителей per вариант (docs/04, 3.3). */
export const botSettings = pgTable("bot_settings", {
  gameId: text("game_id")
    .primaryKey()
    .references(() => games.id),
  enabled: boolean("enabled").notNull().default(false),
  botsCount: integer("bots_count").notNull().default(4),
  amountMin: bigint("amount_min", { mode: "bigint" }).notNull().default(10n),
  amountMax: bigint("amount_max", { mode: "bigint" }).notNull().default(100n),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Журнал действий админки (кто, что, когда). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    adminTelegramId: bigint("admin_telegram_id", { mode: "bigint" }).notNull(),
    action: varchar("action", { length: 100 }).notNull(),
    payload: jsonb("payload"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt)],
);

export const spectatorFinishes = pgTable(
  "spectator_finish",
  {
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    roundId: bigint("round_id", { mode: "number" })
      .notNull()
      .references(() => rounds.id),
  },
  (t) => [primaryKey({ columns: [t.customerId, t.roundId] })],
);

export const favoriteToys = pgTable("favorite_toy", {
  customerId: uuid("customer_id")
    .primaryKey()
    .references(() => customers.id),
  toyId: bigint("toy_id", { mode: "number" })
    .notNull()
    .references(() => toys.id),
});
