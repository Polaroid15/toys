# Технологический стек

Дата фиксации: декабрь 2026. Версии — актуальные LTS/стабильные на момент
старта. Перед стартом проверить, что не вышло новее: https://endoflife.date

## Критерии выбора

1. Основной разработчик и первый ревьюер кода — AI-агент (см. `03-agent-ops.md`);
   язык оценивается по «LLM-нативности» и скорости агент-итераций.
2. Актуальность (LTS, живая экосистема), низкая сложность поддержки.
3. Нагрузка 200k MAU / 20k DAU — с запасом, без оверинжиниринга.
4. Telegram-first: Mini App + Telegram-авторизация.
5. Лёгкий клиент: слабые устройства, слабый интернет.
6. Домен — таймеры и деньги: нужен оркестратор durable-логики (Temporal).

## Итоговый стек

| Слой           | Технология                                               | Версия              | Почему                                                                                                                                                          |
| -------------- | -------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime        | Node.js                                                  | **24 LTS**          | Active LTS (до 04.2028); единый язык FE/BE → общие типы DTO; максимум «LLM-нативности»; socket.io даёт транспорт-фолбэк для слабого интернета                   |
| Monorepo       | pnpm workspaces                                          | 10+                 | `apps/api`, `apps/worker`, `apps/web`, `packages/shared`, `packages/game-core`                                                                                  |
| API-фреймворк  | Fastify + zod (+ type-provider-zod)                      | 5.x                 | schema-first валидация на границах, производительность, зрелые плагины                                                                                          |
| Схемы DTO      | zod                                                      | 4.x                 | **единый источник типов** для API и FE (`packages/shared`)                                                                                                      |
| ORM            | Drizzle ORM + drizzle-kit                                | актуальная          | SQL-видимый и типизированный, лёгкий рантайм; миграции — читаемые SQL-файлы в репо                                                                              |
| Realtime       | socket.io v4 + @socket.io/redis-adapter                  | 4.x                 | авто-реконнект + фолбэк WebSocket→polling (аналог SignalR); комнаты = группы игры; Redis-adapter — broadcast из любого процесса (в т.ч. из Temporal activities) |
| Оркестратор    | Temporal (TS SDK), self-hosted                           | 1.x                 | раунды/ивенты/джобы как durable workflows; переживает деплои и падения; UI с историей воркфлоу; ретраи и идемпотентность из коробки; time-skipping тесты        |
| Бот            | grammY                                                   | актуальная          | современный TS-фреймворк: вебхуки, inline-клавиатуры, Stars                                                                                                     |
| Frontend       | Svelte 5 + TypeScript                                    | Svelte 5.x, TS 5.9+ | минимальный бандл (важно для слабых сетей); типы DTO — из `packages/shared`                                                                                     |
| Сборка FE      | Vite                                                     | 7+                  | стандарт индустрии                                                                                                                                              |
| Стили          | Tailwind CSS                                             | 4                   | темизация через CSS-переменные = сезонные темы без переработки вёрстки                                                                                          |
| Telegram SDK   | @telegram-apps/sdk                                       | 3.x                 | Mini App: initData, themeParams, main button                                                                                                                    |
| Кэш/лидерборды | Redis (или Valkey)                                       | 8.x                 | sorted sets для лидербордов, кэш состояния, pub/sub, adapter socket.io                                                                                          |
| БД             | PostgreSQL                                               | 18                  | обычная реляционная модель; temporal-server использует тот же инстанс (отдельная БД)                                                                            |
| Деньги         | целые минорные единицы (bigint в TS)                     | —                   | Telegram Stars целые; float для денег запрещён                                                                                                                  |
| Auth           | Telegram initData (HMAC-SHA256) → собственный JWT (jose) | —                   | без внешних identity-провайдеров                                                                                                                                |
| Платежи        | Telegram Stars (XTR)                                     | —                   | нативно для Mini App; webhook → Temporal-воркфлоу с идемпотентным зачислением                                                                                   |
| Логи           | pino (JSON) → Grafana Alloy → Loki                       | 10+                 | структурированные логи с trace_id, LogQL для агента                                                                                                             |
| Метрики/трейсы | OpenTelemetry → Prometheus (Mimir) + Grafana             | OTel 1.x            | стандарт, dashboards из коробки                                                                                                                                 |
| Ошибки         | Sentry                                                   | SaaS (free tier)    | Node + Svelte SDK, стектрейсы с сорс-мапами, API для агента                                                                                                     |
| Хостинг        | Docker Compose на 1 VPS (16 GB)                          | —                   | ~3–3.5 ГБ RAM на весь стек; горизонтальный рост — второй инстанс api+worker                                                                                     |
| Reverse proxy  | Caddy                                                    | 2.10+               | авто-HTTPS, HTTP/2, brotli; можно nginx если привычнее                                                                                                          |
| CDN            | Cloudflare (free)                                        | —                   | статика + защита + кэш для слабых сетей                                                                                                                         |
| CI/CD          | GitHub Actions                                           | —                   | агент дружит с `gh` CLI; если GitLab — то же самое в `.gitlab-ci.yml`                                                                                           |
| Тесты          | Vitest, Testcontainers, @temporalio/testing, Playwright  | актуальные          | unit + интеграция с реальными pg/redis; тесты воркфлоу с time-skipping (миллисекунды); smoke e2e                                                                |
| Линт/формат    | Biome + tsc (`strict`, `noUncheckedIndexedAccess`)       | Biome 2.x           | один быстрый инструмент; запрет `any`                                                                                                                           |

## Осознанно НЕ используем

| Что                       | Почему                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------ |
| Kubernetes                | оверинжиниринг для 1–2 инстансов; Compose + blue-green деплой                        |
| NestJS                    | декораторный оверхед и DI-магия — хуже для агент-авторинга, чем модули Fastify       |
| BullMQ / node-cron        | заменены Temporal (durable таймеры, ретраи, история)                                 |
| Bun                       | быстрый, но Temporal SDK официально под Node; эксперименты не в проде                |
| Express                   | устаревший DX против Fastify                                                         |
| class-validator / typebox | один инструмент схем — zod                                                           |
| moment.js / lodash        | нативные возможности JS достаточны                                                   |
| Float для денег           | только целые минорные единицы                                                        |
| Микросервисы              | монорепо с тремя app'ами и общими пакетами; разрезать — при доказанной необходимости |
| GraphQL                   | избыточен; REST + компактные DTO из zod-схем                                         |

## Бюджеты производительности (проверяются в CI)

| Бюджет                                     | Значение                                                    |
| ------------------------------------------ | ----------------------------------------------------------- |
| JS-шелл первого загруза                    | ≤ 200 KB gzip                                               |
| Полный первый экран (с критичной графикой) | ≤ 600 KB                                                    |
| API p95 latency                            | < 300 ms                                                    |
| Время реконнекта realtime                  | < 3 s                                                       |
| Lighthouse (3G throttle)                   | Performance ≥ 80                                            |
| Сборка                                     | `tsc --noEmit` + Biome + тесты зелёные, warnings как ошибки |
