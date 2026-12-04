CREATE TABLE IF NOT EXISTS "bot_settings" (
	"game_id" text PRIMARY KEY,
	"enabled" boolean DEFAULT false NOT NULL,
	"bots_count" integer DEFAULT 4 NOT NULL,
	"amount_min" bigint DEFAULT 10 NOT NULL,
	"amount_max" bigint DEFAULT 100 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
