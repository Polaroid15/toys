CREATE TABLE alpha_day(day date PRIMARY KEY, fee_bps int NOT NULL CHECK(fee_bps BETWEEN 0 AND 800));
CREATE TABLE analytics_consent(customer_id uuid PRIMARY KEY REFERENCES customer(id) ON DELETE CASCADE,
 enabled boolean NOT NULL, changed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE analytics_daily(day date NOT NULL, event text NOT NULL, hits bigint NOT NULL, PRIMARY KEY(day,event));
UPDATE feature_flag SET payload='{"amounts":[1,1,1,2,2,3,4]}' WHERE code='daily_rewards' AND payload='{"amounts":[50,75,100,150,200,300,500]}'::jsonb;
UPDATE feature_flag SET payload='{"amount":2}' WHERE code='gift' AND payload='{"amount":100}'::jsonb;
UPDATE feature_flag SET payload='{"threshold":10,"topUpTo":20}' WHERE code='alpha_faucet' AND payload='{"threshold":200,"topUpTo":500}'::jsonb;
UPDATE feature_flag SET payload='{"prizes":[5,3,2]}' WHERE code='leaderboard_prizes' AND payload='{"prizes":[300,200,100]}'::jsonb;

-- Последние 30 полных дней во всех играх. Fee — системный счёт.
CREATE VIEW alpha_flow AS
WITH bounds AS (SELECT (now() AT TIME ZONE 'UTC')::date AS today),
money AS (
 SELECT (l.created_at AT TIME ZONE 'UTC')::date AS day,
 sum(-l.amount) FILTER(WHERE kind='Choice' AND source_type='choice') AS volume,
 sum(l.amount) AS net, sum(l.amount) FILTER(WHERE kind IN ('Gift','Bonus')) AS gifts,
 sum(l.amount) FILTER(WHERE kind='Refund') AS refunds
 FROM ledger_entry l JOIN customer c ON c.id=l.customer_id CROSS JOIN bounds
 WHERE NOT c.is_bot AND kind<>'Fee'
 AND l.created_at >= ((today-30)::timestamp AT TIME ZONE 'UTC')
 AND l.created_at < (today::timestamp AT TIME ZONE 'UTC') GROUP BY 1
), settled AS (
 SELECT r.id,(r.finished_at AT TIME ZONE 'UTC')::date AS day,
 sum(ch.amount) AS eligible, sum(ch.amount-ch.award_amount) AS fees
 FROM "round" r JOIN choice ch ON ch.round_id=r.id JOIN customer c ON c.id=ch.customer_id CROSS JOIN bounds
 WHERE NOT c.is_bot AND r.state='finished' AND r.config->>'economyVersion'='2'
 AND r.config->>'golden'='false'
 AND r.finished_at >= ((today-30)::timestamp AT TIME ZONE 'UTC')
 AND r.finished_at < (today::timestamp AT TIME ZONE 'UTC')
 GROUP BY r.id HAVING bool_or(ch.is_win)
), totals AS (SELECT day,sum(eligible) AS eligible,sum(fees) AS fees FROM settled GROUP BY day)
SELECT day,coalesce(volume,0) AS volume,coalesce(net,0) AS net,coalesce(gifts,0) AS gifts,
 coalesce(refunds,0) AS refunds,coalesce(eligible,0) AS eligible,coalesce(fees,0) AS fees
 FROM money FULL JOIN totals USING(day);
