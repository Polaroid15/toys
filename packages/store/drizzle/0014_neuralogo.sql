-- Сохраняем идентификаторы фишек, избранное и историю финишей.
UPDATE toy AS t SET title=m.title, image_url=m.image
FROM (VALUES
  ('/content/variants/neuralogo/1.svg', 'ChatGPT', '/content/variants/neuralogo/chatgpt.svg'),
  ('/content/variants/neuralogo/2.svg', 'Claude', '/content/variants/neuralogo/claude.svg'),
  ('/content/variants/neuralogo/3.svg', 'Kimi', '/content/variants/neuralogo/kimi.svg'),
  ('/content/variants/neuralogo/4.svg', 'Qwen', '/content/variants/neuralogo/qwen.svg'),
  ('/content/variants/neuralogo/5.svg', 'GigaChat', '/content/variants/neuralogo/gigachat.png'),
  ('/content/variants/neuralogo/6.svg', 'Gemini', '/content/variants/neuralogo/gemini.svg'),
  ('/content/variants/neuralogo/7.svg', 'Mistral', '/content/variants/neuralogo/mistral.svg'),
  ('/content/variants/neuralogo/8.svg', 'Perplexity', '/content/variants/neuralogo/perplexity.svg')
) AS m(previous, title, image)
WHERE t.game_id='neuralogo' AND t.image_url=m.previous
AND NOT EXISTS (SELECT 1 FROM toy other WHERE other.game_id=t.game_id AND other.image_url=m.image);
UPDATE game SET preview_image='/content/variants/neuralogo/chatgpt.svg'
WHERE slug='neuralogo' AND preview_image='/content/variants/neuralogo/preview.svg';
