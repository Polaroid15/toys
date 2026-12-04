-- 3.2: лексика без казино-слов: bet → choice, Bet → Choice, Win → Award
ALTER TABLE bet RENAME TO choice;
ALTER INDEX bet_idempotency_uidx RENAME TO choice_idempotency_uidx;
ALTER INDEX bet_round_idx RENAME TO choice_round_idx;
ALTER INDEX bet_customer_idx RENAME TO choice_customer_idx;
ALTER TABLE round_mascot RENAME COLUMN total_bet TO total_choice;

UPDATE ledger_entry SET kind = 'Choice' WHERE kind = 'Bet';
UPDATE ledger_entry SET kind = 'Award' WHERE kind = 'Win';

UPDATE round SET config = replace(config::text, '"bettingWindowSec"', '"choiceWindowSec"')::jsonb
WHERE config::text LIKE '%bettingWindowSec%';

UPDATE round SET state = 'choosing' WHERE state = 'betting';
