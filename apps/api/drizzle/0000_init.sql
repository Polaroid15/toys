CREATE TABLE IF NOT EXISTS "customer" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "telegram_user_id" bigint NOT NULL,
  "username" varchar(100),
  "is_bot" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "customer_telegram_uidx" UNIQUE ON ("telegram_user_id")
);

CREATE TABLE IF NOT EXISTS "game" (
  "id" text PRIMARY KEY,
  "slug" varchar(50) NOT NULL,
  "title" varchar(100) NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "theme" jsonb,
  "config" jsonb,
  CONSTRAINT "game_slug_uidx" UNIQUE ON ("slug")
);

CREATE TABLE IF NOT EXISTS "points_entry" (
  "id" bigserial PRIMARY KEY,
  "customer_id" uuid NOT NULL,
  "game_id" text NOT NULL,
  "round_id" bigint,
  "points" bigint NOT NULL,
  "reason" varchar(20) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  ALTER TABLE "points_entry"
    ADD CONSTRAINT "points_entry_customer_id_customer_id_fk"
    FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT;
  ALTER TABLE "points_entry"
    ADD CONSTRAINT "points_entry_game_id_game_id_fk"
    FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "points_entry_customer_idx" ON "points_entry" ("customer_id");
