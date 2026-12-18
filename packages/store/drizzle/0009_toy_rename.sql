-- Легаси «mascot» → «toy»: домен проекта — Toys, термин «маскот» уходит.
-- Таблицы, колонки и индексы; NOT NULL/pkey-имена не переименовываем (шум).
ALTER TABLE mascot RENAME TO toy;
ALTER TABLE round_mascot RENAME TO round_toy;

ALTER TABLE round_toy RENAME COLUMN mascot_id TO toy_id;
-- choice — переименованная в 0002 legacy-таблица bet; not-null констрейнт
-- мог остаться со старым именем bet_mascot_id_not_null (косметика)
ALTER TABLE choice RENAME COLUMN mascot_id TO toy_id;
ALTER TABLE IF EXISTS bet RENAME COLUMN mascot_id TO toy_id;

ALTER INDEX mascot_game_idx RENAME TO toy_game_idx;
ALTER INDEX round_mascot_round_idx RENAME TO round_toy_round_idx;
