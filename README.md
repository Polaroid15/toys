# Toys

Многопользовательская игра-прогноз в Telegram (Mini App): раунды с маскотами,
прогнозы, розыгрыш в реальном времени через WebSocket. С первого дня встроен
**сезонный движок** — тематические оформления и ивент-механики (подарки,
пасхалки) включаются и выключаются по календарю без релизов. Здоровье игры
мониторит **AI-агент**: логи, метрики, хотфиксы через PR с человеческим
подтверждением.

> Название рабочее. Референс-архитектура — старый проект `mascot`.

## Стек (кратко)

| Слой           | Выбор                                                                          |
| -------------- | ------------------------------------------------------------------------------ |
| Backend        | Node.js 24 LTS, Fastify 5 + zod, Drizzle ORM + PostgreSQL 18, Redis, socket.io |
| Оркестратор    | Temporal (TS SDK, self-hosted): раунды, ивенты, джобы — durable workflows      |
| Frontend       | Svelte 5 + TypeScript + Vite + Tailwind CSS 4, @telegram-apps/sdk              |
| Инфра          | pnpm workspaces, Docker Compose на VPS, Caddy, Cloudflare CDN                  |
| Наблюдаемость  | pino → Loki, OpenTelemetry → Prometheus/Mimir, Grafana, Temporal UI, Sentry    |
| Auth / платежи | Telegram initData → JWT (jose); Telegram Stars, бот на grammY                  |
| CI/CD          | GitHub Actions, blue-green деплой                                              |

Полное обоснование: [docs/01-stack.md](docs/01-stack.md)

## Документация

- [docs/00-overview.md](docs/00-overview.md) — идея, цели, профиль нагрузки
- [docs/01-stack.md](docs/01-stack.md) — стек и обоснование выбора
- [docs/02-architecture.md](docs/02-architecture.md) — архитектура, Temporal-воркфлоу, схема данных, сезонный движок
- [docs/03-agent-ops.md](docs/03-agent-ops.md) — двухагентный ревью, дежурство, ранбуки, CI/CD, права
- [docs/04-roadmap.md](docs/04-roadmap.md) — этапы разработки
- [docs/05-frontend.md](docs/05-frontend.md) — навигация, экраны, очки, Telegram-интеграция

## Разработка (агенты + модель)

Проект пишется, ревьюится и сопровождается AI-агентами:

- **Агент-автор:** ZCode (CLI-агент для разработки, cron-автоматизации для дежурства)
- **Агент-ревьюер:** тот же движок, отдельный чистый контекст — адверсариальный
  ревью каждого PR по формальным чеклистам (деньги, детерминизм Temporal,
  безопасность, качество тестов)
- **Модель:** GLM-5.3-Flash (Z.AI)
- **Человек:** продуктовые решения, подтверждение деплоев в прод

Разделение ответственности и правила действий агентов — в
[docs/03-agent-ops.md](docs/03-agent-ops.md).

## Структура (план)

```
toys/
  apps/
    api/         Fastify: REST, socket.io, auth
    worker/      Temporal worker: workflows + activities
    web/         Svelte 5 + Vite (Mini App игроков)
    admin/       Svelte 5 + Vite (админ-панель: конфигурация + статистика)
  packages/
    shared/      zod-схемы DTO + типы (api, web, admin)
    game-core/   чистая доменная логика (шансы, кошелёк, state machine)
  content/       контент-паки: варианты игры и ивентовые темы
  deploy/        docker-compose, Caddyfile, grafana/loki, blue-green скрипты
  docs/          документация проекта
```

## Статус

- **Этап 0 (скелет) — готов.**
- **Этап 1 (ядро игры + варианты) — готов, проверен живым e2e:**
  - auth: Telegram initData → JWT (+ dev-вход), полный профиль Telegram
    и гео (по согласию) пишутся в БД; в профиле видно только имя,
    меняется свободно
  - `RoundWorkflow` (окно выбора → гонка очков → финализация) + `GameLoopWorkflow`
    на каждый вариант; переживают рестарты
  - деньги: Wallet с ledger-журналом, идемпотентные прогнозы, паримутюш-выплаты
    с RTP 95%, возврат при неугаданном призовой фонде — **проверено живым прогоном**:
    призовой фонд 400 → выплата 380 (ровно 95%), ledger сошёлся до копейки
  - socket.io + Redis event bus, CCU в лобби, лидерборд (порог 200 очков)
  - 3 варианта × 8 SVG-маскотов, мини-админка (варианты/маскоты/баланс/audit)
  - тесты: 23 (unit + интеграция на деньги + time-skipping)

### Запуск локально

```bash
pnpm install
cd deploy && docker compose --profile dev up -d --build   # инфра + api + worker
# миграция и seed (после первого старта postgres):
docker compose exec -T postgres psql -U toys -d toys < ../packages/store/drizzle/0000_init.sql
docker compose exec -T postgres psql -U toys -d toys < seed.sql
# фронт:
pnpm dev:web        # http://localhost:5173 (dev-вход без Telegram)
pnpm dev:admin      # http://localhost:5174
```

- **Этап 2 (сезонный движок) — готов, проверен живым прогоном:**
  календарь `SeasonalEvent` + `SeasonalEventWorkflow` (активация/деактивация
  по таймерам), флаги-kill switches, темы поверх борд (`GET /theme` +
  `event:theme` в realtime), `GiftFeature` (ежедневный подарок, идемпотентно
  по дню), админка: ивенты/флаги/раунды с force-finish.
  Проверено: включение ивента → тема применилась → подарок забран (один раз
  в день) → kill switch → тема откатилась. Ивент «Новый год 2027»
  (20.12–15.01) уже в календаре — включится сам.
- Этап 3 (боты, удержание, монетизация, статистика) — следующий.
  См. [docs/04-roadmap.md](docs/04-roadmap.md).
