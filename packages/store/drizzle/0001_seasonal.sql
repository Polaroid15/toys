CREATE TABLE IF NOT EXISTS "seasonal_event" (
	"id" text PRIMARY KEY,
	"code" varchar(50) NOT NULL,
	"title" varchar(100) NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"theme" jsonb,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seasonal_event_code_uidx" UNIQUE ("code")
);

CREATE TABLE IF NOT EXISTS "feature_flag" (
	"code" varchar(50) PRIMARY KEY,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"payload" jsonb,
	"required_event_code" varchar(50),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "customer_gift_claim" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"event_code" varchar(50) NOT NULL,
	"claimed_day" date NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_gift_claim_uidx" UNIQUE ("customer_id","event_code","claimed_day")
);

ALTER TABLE "round" ADD COLUMN IF NOT EXISTS "workflow_id" varchar(100);

CREATE INDEX IF NOT EXISTS "seasonal_event_window_idx" ON "seasonal_event" ("starts_at","ends_at");
