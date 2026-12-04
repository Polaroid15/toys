ALTER TABLE "customer" ADD COLUMN IF NOT EXISTS "referral_code" varchar(30);
ALTER TABLE "customer" ADD COLUMN IF NOT EXISTS "referred_by" uuid;

CREATE UNIQUE INDEX IF NOT EXISTS "customer_referral_code_uidx" ON "customer" ("referral_code");
