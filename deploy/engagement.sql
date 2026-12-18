-- Только добровольные события. Число открытий, не уникальные пользователи.
WITH days AS (
 SELECT (now() AT TIME ZONE 'UTC')::date - n AS day FROM generate_series(1,30) n
)
SELECT day,coalesce(jsonb_object_agg(event,hits) FILTER(WHERE event IS NOT NULL),'{}') AS events
 FROM days LEFT JOIN analytics_daily USING(day) GROUP BY day ORDER BY day;
