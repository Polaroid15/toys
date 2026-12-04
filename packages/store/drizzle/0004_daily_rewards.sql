CREATE TABLE IF NOT EXISTS "customer_daily_reward" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"claimed_day" date NOT NULL,
	"streak" integer NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_daily_reward_uidx" UNIQUE ("customer_id","claimed_day")
);

INSERT INTO feature_flag (code, is_enabled, payload)
VALUES ('daily_rewards', true, '{"amounts":[50,75,100,150,200,300,500]}'::jsonb)
ON CONFLICT (code) DO NOTHING;
