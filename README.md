# Toys

Многопользовательская игра-ставка в Telegram (Mini App): раунды с маскотами,
ставки, розыгрыш в реальном времени через WebSocket. С первого дня встроен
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

- **Этап 0 (скелет) — готов:** монорепо, api/worker/web/admin, Temporal
  hello-workflow с time-skipping тестом, docker-compose (профили dev/full),
  CI. Локально: `pnpm install`, инфраструктура — `docker compose --profile
  dev up --build` (из `deploy/`), web в dev — `pnpm dev:web`.
- Этап 1 (ядро игры + варианты) — следующий.
  См. [docs/04-roadmap.md](docs/04-roadmap.md).
