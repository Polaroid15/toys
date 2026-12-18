-- Псевдонимы ограничены одной трибуной. Нет связи с профилем, суммами или кошельком.
CREATE TABLE IF NOT EXISTS tribune_round (
  room text NOT NULL,
  member text NOT NULL,
  round_id bigint NOT NULL REFERENCES "round"(id) ON DELETE CASCADE,
  toy_id bigint REFERENCES toy(id),
  watched boolean NOT NULL DEFAULT false,
  PRIMARY KEY(room, round_id, member)
);
