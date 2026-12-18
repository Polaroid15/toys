SELECT sum(volume) AS turnover, sum(gifts) AS gifts_and_bonuses, sum(refunds) AS refunds,
 sum(net) AS balance_change, round(-100*sum(net)/nullif(sum(volume),0),3) AS deficit_pct,
 sum(eligible) AS adjustable_turnover, sum(fees) AS retained,
 (SELECT fee_bps FROM alpha_day ORDER BY day DESC LIMIT 1) AS current_bps FROM alpha_flow;
