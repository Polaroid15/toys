CREATE TABLE IF NOT EXISTS "customer_second_chance" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"round_id" bigint NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_second_chance_uidx" UNIQUE ("customer_id","round_id")
);

INSERT INTO feature_flag (code, is_enabled, payload)
VALUES ('second_chance', true, '{"percent":50}'::jsonb)
ON CONFLICT (code) DO NOTHING;
