CREATE TABLE IF NOT EXISTS "metric_daily" (
	"day" date UNIQUE NOT NULL,
	"dau" integer DEFAULT 0 NOT NULL,
	"new_players" integer DEFAULT 0 NOT NULL,
	"choices_count" integer DEFAULT 0 NOT NULL,
	"stars_in" bigint DEFAULT 0 NOT NULL,
	"stars_out" bigint DEFAULT 0 NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
