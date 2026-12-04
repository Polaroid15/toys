CREATE TABLE IF NOT EXISTS "customer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"telegram_user_id" bigint NOT NULL,
	"username" varchar(100),
	"is_bot" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tg_first_name" varchar(100),
	"tg_last_name" varchar(100),
	"tg_username" varchar(100),
	"tg_language_code" varchar(16),
	"tg_photo_url" text,
	"tg_is_premium" boolean,
	"tg_raw" jsonb,
	"tg_auth_date" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"location_lat" double precision,
	"location_lon" double precision,
	"location_accuracy_m" double precision,
	"location_source" varchar(20),
	"location_at" timestamp with time zone,
	CONSTRAINT "customer_telegram_uidx" UNIQUE ("telegram_user_id")
);

CREATE TABLE IF NOT EXISTS "user_balance" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"currency_id" integer DEFAULT 1 NOT NULL,
	"balance" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "user_balance_customer_uidx" UNIQUE ("customer_id","currency_id")
);

CREATE TABLE IF NOT EXISTS "ledger_entry" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"balance_after" bigint NOT NULL,
	"kind" varchar(20) NOT NULL,
	"source_type" varchar(50),
	"source_id" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "game" (
	"id" text PRIMARY KEY,
	"slug" varchar(50) NOT NULL,
	"title" varchar(100) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"theme" jsonb,
	"config" jsonb,
	"preview_image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_slug_uidx" UNIQUE ("slug")
);

CREATE TABLE IF NOT EXISTS "mascot" (
	"id" bigserial PRIMARY KEY,
	"game_id" text NOT NULL,
	"title" varchar(100) NOT NULL,
	"image_url" text NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "round" (
	"id" bigserial PRIMARY KEY,
	"game_id" text NOT NULL,
	"state" varchar(20) DEFAULT 'betting' NOT NULL,
	"choice_end_time" timestamp with time zone NOT NULL,
	"iterations_count" integer NOT NULL,
	"current_iteration" integer DEFAULT 0 NOT NULL,
	"config" jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "round_mascot" (
	"id" bigserial PRIMARY KEY,
	"round_id" bigint NOT NULL,
	"mascot_id" bigint NOT NULL,
	"order_number" integer NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"total_bet" bigint DEFAULT 0 NOT NULL,
	"users_count" integer DEFAULT 0 NOT NULL,
	"is_win" boolean
);

CREATE TABLE IF NOT EXISTS "bet" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"round_id" bigint NOT NULL,
	"mascot_id" bigint NOT NULL,
	"amount" bigint NOT NULL,
	"award_amount" bigint,
	"is_win" boolean,
	"idempotency_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bet_idempotency_uidx" UNIQUE ("idempotency_key")
);

CREATE TABLE IF NOT EXISTS "points_entry" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"round_id" bigint,
	"points" integer NOT NULL,
	"reason" varchar(20) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "audit_log" (
	"id" bigserial PRIMARY KEY,
	"admin_telegram_id" bigint NOT NULL,
	"action" varchar(100) NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
	ALTER TABLE "user_balance" ADD CONSTRAINT "user_balance_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT;
	ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT;
	ALTER TABLE "game" ADD CONSTRAINT "game_slug_uidx" UNIQUE ("slug");
	ALTER TABLE "mascot" ADD CONSTRAINT "mascot_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT;
	ALTER TABLE "round" ADD CONSTRAINT "round_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT;
	ALTER TABLE "round_mascot" ADD CONSTRAINT "round_mascot_round_id_round_id_fk" FOREIGN KEY ("round_id") REFERENCES "round"("id") ON DELETE RESTRICT;
	ALTER TABLE "round_mascot" ADD CONSTRAINT "round_mascot_mascot_id_mascot_id_fk" FOREIGN KEY ("mascot_id") REFERENCES "mascot"("id") ON DELETE RESTRICT;
	ALTER TABLE "bet" ADD CONSTRAINT "bet_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT;
	ALTER TABLE "bet" ADD CONSTRAINT "bet_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT;
	ALTER TABLE "bet" ADD CONSTRAINT "bet_round_id_round_id_fk" FOREIGN KEY ("round_id") REFERENCES "round"("id") ON DELETE RESTRICT;
	ALTER TABLE "bet" ADD CONSTRAINT "bet_mascot_id_mascot_id_fk" FOREIGN KEY ("mascot_id") REFERENCES "mascot"("id") ON DELETE RESTRICT;
	ALTER TABLE "points_entry" ADD CONSTRAINT "points_entry_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT;
	ALTER TABLE "points_entry" ADD CONSTRAINT "points_entry_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT;
EXCEPTION
	WHEN duplicate_object THEN null;
	WHEN duplicate_table THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "ledger_entry_customer_idx" ON "ledger_entry" ("customer_id","created_at" DESC);
CREATE INDEX IF NOT EXISTS "ledger_entry_kind_idx" ON "ledger_entry" ("kind");
CREATE INDEX IF NOT EXISTS "mascot_game_idx" ON "mascot" ("game_id");
CREATE INDEX IF NOT EXISTS "round_game_state_idx" ON "round" ("game_id","state");
CREATE INDEX IF NOT EXISTS "round_game_id_idx" ON "round" ("game_id","id" DESC);
CREATE INDEX IF NOT EXISTS "round_mascot_round_idx" ON "round_mascot" ("round_id");
CREATE INDEX IF NOT EXISTS "bet_round_idx" ON "bet" ("round_id");
CREATE INDEX IF NOT EXISTS "bet_customer_idx" ON "bet" ("customer_id");
CREATE INDEX IF NOT EXISTS "points_entry_customer_idx" ON "points_entry" ("customer_id");
CREATE INDEX IF NOT EXISTS "audit_log_created_idx" ON "audit_log" ("created_at" DESC);
