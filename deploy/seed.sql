-- Seed Этапа 1: три варианта × 8 игрушек (контент: content/variants/*)
-- Применение: docker compose exec -T postgres psql -U toys -d toys < deploy/seed.sql

-- Режимы: fruits — классика (8, один победитель), animals — ротация (5, один),
-- shapes — подиум (8, приз у тройки). Меняется в админке без деплоя.
INSERT INTO game (id, slug, title, is_active, config)
VALUES
  ('fruits',  'fruits',  'Фрукты',  true, '{"toysPerRound":8,"winnerMode":"single","goldenChanceBps":1500}'),
  ('animals', 'animals', 'Зверушки', true, '{"toysPerRound":5,"winnerMode":"single","goldenChanceBps":1500}'),
  ('shapes',  'shapes',  'Фигуры',  true, '{"toysPerRound":8,"winnerMode":"podium3","goldenChanceBps":1500}')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO toy (game_id, title, image_url)
SELECT g.id, t.title, t.image_url
FROM (VALUES
  ('fruits', 'Яблоко',   '/content/variants/fruits/1.svg'),
  ('fruits', 'Лимон',    '/content/variants/fruits/2.svg'),
  ('fruits', 'Вишня',    '/content/variants/fruits/3.svg'),
  ('fruits', 'Груша',    '/content/variants/fruits/4.svg'),
  ('fruits', 'Арбуз',    '/content/variants/fruits/5.svg'),
  ('fruits', 'Апельсин', '/content/variants/fruits/6.svg'),
  ('fruits', 'Слива',    '/content/variants/fruits/7.svg'),
  ('fruits', 'Киви',     '/content/variants/fruits/8.svg'),
  ('animals', 'Кот',     '/content/variants/animals/1.svg'),
  ('animals', 'Панда',   '/content/variants/animals/2.svg'),
  ('animals', 'Лис',     '/content/variants/animals/3.svg'),
  ('animals', 'Зайка',   '/content/variants/animals/4.svg'),
  ('animals', 'Жаба',    '/content/variants/animals/5.svg'),
  ('animals', 'Пингвин', '/content/variants/animals/6.svg'),
  ('animals', 'Медведь', '/content/variants/animals/7.svg'),
  ('animals', 'Сова',    '/content/variants/animals/8.svg'),
  ('shapes', 'Круг',       '/content/variants/shapes/1.svg'),
  ('shapes', 'Квадрат',    '/content/variants/shapes/2.svg'),
  ('shapes', 'Треугольник','/content/variants/shapes/3.svg'),
  ('shapes', 'Гексагон',   '/content/variants/shapes/4.svg'),
  ('shapes', 'Звезда',     '/content/variants/shapes/5.svg'),
  ('shapes', 'Ромб',       '/content/variants/shapes/6.svg'),
  ('shapes', 'Кольцо',     '/content/variants/shapes/7.svg'),
  ('shapes', 'Пентагон',   '/content/variants/shapes/8.svg')
) AS t(game_slug, title, image_url)
JOIN game g ON g.slug = t.game_slug
WHERE NOT EXISTS (
  SELECT 1 FROM toy m WHERE m.game_id = g.id AND m.image_url = t.image_url
);

-- Этап 2: сезонный ивент «Новый год 2027» + флаг подарка
INSERT INTO seasonal_event (id, code, title, starts_at, ends_at, theme, is_enabled)
VALUES (
  'new_year_2027', 'new_year_2027', 'Новый год 2027',
  '2026-12-20T00:00:00+00:00', '2027-01-15T23:59:59+00:00',
  '{"palette":{"brand":"#7BC8F0","background":"#0B1220","surface":"#12203A","text":"#EAF4FF"},"assets":{},"texts":{"greeting":"С наступающим!","gift_title":"Подарок от Деда Мороза"}}'::jsonb,
  true
)
ON CONFLICT (code) DO NOTHING;

INSERT INTO feature_flag (code, is_enabled, payload, required_event_code)
VALUES ('gift', true, '{"amount":2}'::jsonb, 'new_year_2027')
ON CONFLICT (code) DO UPDATE SET payload = EXCLUDED.payload, required_event_code = EXCLUDED.required_event_code;

-- Альфа: платежи Stars выключены (нарисованные звёзды), кран звёзд включён.
-- На «настоящем» запуске: stars_payments → on, alpha_faucet → off (админкой).
INSERT INTO feature_flag (code, is_enabled, payload, required_event_code)
VALUES
  ('stars_payments', false, '{}'::jsonb, NULL),
  ('alpha_faucet', true, '{"threshold":10,"topUpTo":20}'::jsonb, NULL),
  ('quests', true, '{}'::jsonb, NULL)
ON CONFLICT (code) DO NOTHING;

-- 3.5: призы лидерборда (топ-3 за день)
INSERT INTO feature_flag (code, is_enabled, payload, required_event_code)
VALUES ('leaderboard_prizes', true, '{"prizes":[5,3,2]}'::jsonb, NULL)
ON CONFLICT (code) DO NOTHING;

-- 3.5/Э5: вариант «Нейронки» (контент: content/variants/neuralogo/*)
INSERT INTO game (id, slug, title, is_active, config, preview_image)
VALUES ('neuralogo', 'neuralogo', 'Нейронки', true, '{"toysPerRound":6,"winnerMode":"single","goldenChanceBps":1500}', '/content/variants/neuralogo/chatgpt.svg')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO toy (game_id, title, image_url)
SELECT 'neuralogo', t.title, t.image_url
FROM (VALUES
  ('ChatGPT', '/content/variants/neuralogo/chatgpt.svg'),
  ('Claude', '/content/variants/neuralogo/claude.svg'),
  ('Kimi', '/content/variants/neuralogo/kimi.svg'),
  ('Qwen', '/content/variants/neuralogo/qwen.svg'),
  ('GigaChat', '/content/variants/neuralogo/gigachat.png'),
  ('Gemini', '/content/variants/neuralogo/gemini.svg'),
  ('Mistral', '/content/variants/neuralogo/mistral.svg'),
  ('Perplexity', '/content/variants/neuralogo/perplexity.svg'),
  ('DeepSeek', '/content/variants/neuralogo/deepseek.svg')
) AS t(title, image_url)
WHERE NOT EXISTS (SELECT 1 FROM toy m WHERE m.game_id = 'neuralogo' AND m.image_url = t.image_url);

-- Э5: ивент «8 марта 2027» (01.03–10.03) — календарь, включится сам
INSERT INTO seasonal_event (id, code, title, starts_at, ends_at, theme, is_enabled)
VALUES (
  'march8_2027', 'march8_2027', '8 Марта',
  '2027-03-01T00:00:00+00:00', '2027-03-10T23:59:59+00:00',
  '{"palette":{"brand":"#E8A0BF","background":"#1B1225","surface":"#2A1B33","text":"#F5EAF2"},"assets":{},"texts":{"greeting":"С 8 Марта!"}}'::jsonb,
  true
)
ON CONFLICT (code) DO NOTHING;

-- Системный аккаунт платформы: получатель доли фонда (10000 − rtpBps), ledger kind='Fee'
INSERT INTO customer (id, telegram_user_id, username, is_bot)
VALUES ('00000000-0000-0000-0000-000000000001', 0, 'platform', true)
ON CONFLICT DO NOTHING;
