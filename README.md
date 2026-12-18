# Toys

Многопользовательская игра-прогноз в Telegram (Mini App): раунды с игрушками,
прогнозы, розыгрыш в реальном времени через WebSocket. С первого дня встроен
**сезонный движок** — тематические оформления и ивент-механики (подарки,
пасхалки) включаются и выключаются по календарю без релизов. Здоровье игры
мониторит **AI-агент**: логи, метрики, хотфиксы через PR с человеческим
подтверждением.

> Название рабочее. Референс-архитектура — старый проект `toy`.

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
- [Стиль фронтенда и визуальные образцы](docs/10-frontend-design.md) — руководство для автора и ревьюера `apps/web`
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
- **Этап 1 (ядро игры) — готов** (живой e2e).
- **Этап 2 (сезонный движок) — готов** (живой цикл ивента).
- **Этап 3 (удержание и монетизация) — готов**, подэтапы 3.1–3.9 отдельными
  коммитами: непрерывные раунды, лексика без азартных слов, боты-наполнители,
  ежедневные награды, лидерборд с периодами и призами, «Второй шанс»,
  Telegram Stars + бот, рефералы, статистика в админке. Полный тестовый
  марафон — по завершении этапа (см. 3.10).
- Этап 4 (агент-оператор) — в работе. Этап 5 (масштаб) — финал.

### Запуск локально

```bash
pnpm install
cd deploy && docker compose --profile dev up -d --build   # инфра + api + worker
# миграции (по порядку) и seed:
for f in ../packages/store/drizzle/*.sql; do docker compose exec -T postgres psql -U toys -d toys < $f; done
docker compose exec -T postgres psql -U toys -d toys < seed.sql
# фронт:
pnpm dev:web        # http://localhost:5173 (dev-вход без Telegram)
pnpm dev:admin      # http://localhost:5174
```

Важно после обновления кода воркфлоу: старые game-loop воркфлоу продолжают
исполняться по своей истории. Перезапуск циклов:
`docker compose exec temporal temporal workflow terminate --address temporal:7233 --query "WorkflowId STARTS_WITH 'game-loop'" --yes`
и `docker compose restart worker`.
