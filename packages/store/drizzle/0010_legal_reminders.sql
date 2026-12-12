-- Альфа-спринт: акцепт соглашения, напоминания, антифрод-IP
ALTER TABLE customer ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
ALTER TABLE customer ADD COLUMN IF NOT EXISTS terms_version varchar(20);
ALTER TABLE customer ADD COLUMN IF NOT EXISTS reminders_enabled boolean DEFAULT false NOT NULL;
ALTER TABLE customer ADD COLUMN IF NOT EXISTS last_ip varchar(64);
ALTER TABLE customer ADD COLUMN IF NOT EXISTS reminders_last_sent date;
