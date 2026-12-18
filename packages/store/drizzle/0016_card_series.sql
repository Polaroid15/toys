-- Стабильный номер внутри серии, не зависит от костюма и позиции на трассе.
ALTER TABLE toy ADD COLUMN IF NOT EXISTS card_number integer;
CREATE UNIQUE INDEX IF NOT EXISTS toy_card_number_idx ON toy(game_id,card_number);

UPDATE toy t SET card_number=c.num
FROM game g, (VALUES
  ('fruits', '/content/variants/fruits/1.svg', 1),
  ('fruits', '/content/variants/fruits/2.svg', 2),
  ('fruits', '/content/variants/fruits/3.svg', 3),
  ('fruits', '/content/variants/fruits/4.svg', 4),
  ('fruits', '/content/variants/fruits/5.svg', 5),
  ('fruits', '/content/variants/fruits/6.svg', 6),
  ('fruits', '/content/variants/fruits/7.svg', 7),
  ('fruits', '/content/variants/fruits/8.svg', 8),
  ('animals', '/content/variants/animals/1.svg', 1),
  ('animals', '/content/variants/animals/2.svg', 2),
  ('animals', '/content/variants/animals/3.svg', 3),
  ('animals', '/content/variants/animals/4.svg', 4),
  ('animals', '/content/variants/animals/5.svg', 5),
  ('animals', '/content/variants/animals/6.svg', 6),
  ('animals', '/content/variants/animals/7.svg', 7),
  ('animals', '/content/variants/animals/8.svg', 8),
  ('shapes', '/content/variants/shapes/1.svg', 1),
  ('shapes', '/content/variants/shapes/2.svg', 2),
  ('shapes', '/content/variants/shapes/3.svg', 3),
  ('shapes', '/content/variants/shapes/4.svg', 4),
  ('shapes', '/content/variants/shapes/5.svg', 5),
  ('shapes', '/content/variants/shapes/6.svg', 6),
  ('shapes', '/content/variants/shapes/7.svg', 7),
  ('shapes', '/content/variants/shapes/8.svg', 8),
  ('olymp', '/content/variants/olymp/lightning.svg', 1),
  ('olymp', '/content/variants/olymp/waves.svg', 2),
  ('olymp', '/content/variants/olymp/sun.svg', 3),
  ('olymp', '/content/variants/olymp/wind.svg', 4),
  ('olymp', '/content/variants/olymp/moon-stars.svg', 5),
  ('neuralogo', '/content/variants/neuralogo/chatgpt.svg', 1),
  ('neuralogo', '/content/variants/neuralogo/claude.svg', 2),
  ('neuralogo', '/content/variants/neuralogo/kimi.svg', 3),
  ('neuralogo', '/content/variants/neuralogo/qwen.svg', 4),
  ('neuralogo', '/content/variants/neuralogo/gigachat.png', 5),
  ('neuralogo', '/content/variants/neuralogo/gemini.svg', 6),
  ('neuralogo', '/content/variants/neuralogo/perplexity.svg', 7),
  ('neuralogo', '/content/variants/neuralogo/deepseek.svg', 8),
  ('neuralogo', '/content/variants/neuralogo/mistral.svg', 9)
) c(slug,image,num)
WHERE g.slug=c.slug AND t.game_id=g.id AND t.image_url=c.image AND t.card_number IS NULL
AND t.id=(SELECT min(x.id) FROM toy x WHERE x.game_id=g.id AND x.image_url=c.image)
AND NOT EXISTS (SELECT 1 FROM toy x WHERE x.game_id=g.id AND x.card_number=c.num);

INSERT INTO toy (game_id,title,image_url,card_number)
SELECT g.id,c.title,c.image,c.num FROM game g JOIN (VALUES
  ('animals', 'Пёс', '/content/variants/animals/dog.svg', 9),
  ('animals', 'Рыбка', '/content/variants/animals/fish.svg', 10),
  ('animals', 'Бабочка', '/content/variants/animals/butterfly.svg', 11),
  ('animals', 'Мустанг', '/content/variants/animals/horse.svg', 12),
  ('shapes', 'Сердце', '/content/variants/shapes/heart.svg', 9),
  ('shapes', 'Куб', '/content/variants/shapes/cube.svg', 10),
  ('shapes', 'Спираль', '/content/variants/shapes/spiral.svg', 11),
  ('shapes', 'Кристалл', '/content/variants/shapes/diamonds-four.svg', 12),
  ('olymp', 'Пламя', '/content/variants/olymp/fire.svg', 6),
  ('olymp', 'Радуга', '/content/variants/olymp/rainbow.svg', 7),
  ('olymp', 'Планета', '/content/variants/olymp/planet.svg', 8),
  ('olymp', 'Метеор', '/content/variants/olymp/meteor.svg', 9),
  ('fruits', 'Банан', '/content/variants/fruits/banana.svg', 9),
  ('fruits', 'Виноград', '/content/variants/fruits/grapes.svg', 10),
  ('fruits', 'Клубника', '/content/variants/fruits/berry.svg', 11),
  ('fruits', 'Ананас', '/content/variants/fruits/pineapple.svg', 12)
) c(slug,title,image,num) ON g.slug=c.slug
WHERE NOT EXISTS (SELECT 1 FROM toy x WHERE x.game_id=g.id AND x.image_url=c.image)
ON CONFLICT (game_id,card_number) DO NOTHING;
