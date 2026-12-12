-- Страховка ставки: выбор сделан со страховкой (+20% к списанию, проигрыш → возврат 50%)
ALTER TABLE choice ADD COLUMN IF NOT EXISTS insured boolean DEFAULT false NOT NULL;
