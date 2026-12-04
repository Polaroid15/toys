CREATE TABLE IF NOT EXISTS "payment" (
	"id" bigserial PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"charge_id" varchar(100) NOT NULL,
	"amount" bigint NOT NULL,
	"status" varchar(20) DEFAULT 'paid' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_charge_uidx" UNIQUE ("charge_id")
);

INSERT INTO feature_flag (code, is_enabled, payload)
VALUES ('topup', true, '{}'::jsonb)
ON CONFLICT (code) DO NOTHING;
