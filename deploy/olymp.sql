-- Повторный запуск сохраняет настройки и набор участников, изменённые администратором.
WITH added AS (
 INSERT INTO game (id,slug,title,is_active,config,preview_image)
 VALUES ('olymp','olymp','Олимп',true,'{"toysPerRound":5,"winnerMode":"olymp","goldenChanceBps":1500}','/content/variants/olymp/lightning.svg')
 ON CONFLICT (slug) DO NOTHING RETURNING id
)
INSERT INTO toy (game_id,title,image_url)
SELECT added.id,racer.title,'/content/variants/olymp/'||racer.art||'.svg'
FROM added CROSS JOIN (VALUES ('Гром','lightning'),('Волна','waves'),('Солнце','sun'),('Ветер','wind'),('Луна','moon-stars')) AS racer(title,art);
