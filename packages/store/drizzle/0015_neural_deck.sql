UPDATE game SET config=jsonb_set(config,'{toysPerRound}','6')
WHERE slug='neuralogo' AND config->>'toysPerRound'='5';
INSERT INTO toy (game_id,title,image_url)
SELECT g.id,'DeepSeek','/content/variants/neuralogo/deepseek.svg'
FROM game g WHERE slug='neuralogo' AND NOT EXISTS (
  SELECT 1 FROM toy WHERE game_id=g.id AND image_url='/content/variants/neuralogo/deepseek.svg'
);
