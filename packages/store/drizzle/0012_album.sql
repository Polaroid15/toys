CREATE TABLE IF NOT EXISTS spectator_finish (
 customer_id uuid NOT NULL REFERENCES customer(id),
 round_id bigint NOT NULL REFERENCES "round"(id),
 PRIMARY KEY(customer_id,round_id)
);
CREATE TABLE IF NOT EXISTS favorite_toy (
 customer_id uuid PRIMARY KEY REFERENCES customer(id),
 toy_id bigint NOT NULL REFERENCES toy(id)
);
CREATE INDEX IF NOT EXISTS choice_spectator_idx ON choice(round_id,customer_id);
