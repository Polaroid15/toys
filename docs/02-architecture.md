# Архитектура

## Общая схема

```
Telegram-клиенты (Mini App, Svelte SPA)
        │ HTTPS / WSS
        ▼
[Cloudflare CDN] ── статика FE (immutable cache + service worker)
        │
        ▼
[Caddy на VPS] ── reverse proxy, авто-HTTPS, HTTP/2
        │
        ├──▶ apps/api (Fastify): REST + socket.io
        │         │
        │         ├──▶ PostgreSQL 18 (данные, ledger; отдельная БД для Temporal)
        │         ├──▶ Redis (кэш, sorted sets, pub/sub, adapter socket.io)
        │         └──▶ apps/worker (Temporal worker) ──▶ temporal-server + temporal-ui
        │                                                  │
        └──▶ apps/web (статика Svelte)                     └── workflows/activities:
                                                               раунды, ивенты, джобы,
                                                               платежи
```

Поток игровых событий: activity воркера публикует событие в Redis pub/sub →
`apps/api` подписан и эмитит в комнаты socket.io. Так события исходят из
любого процесса и не зависят от того, где живёт логика раунда.

## Монорепо

```
apps/
  api/       Fastify: REST, socket.io, auth, healthchecks
  worker/    Temporal worker: workflows + activities
  web/       Svelte 5 + Vite (Mini App игроков)
  admin/     Svelte 5 + Vite (админ-панель, отдельная сборка)
packages/
  shared/    zod-схемы DTO + типы (api, web, admin)
  game-core/ чистая доменная логика: шансы, кошелёк-правила, state machine раунда
             (без I/O — чистые функции, максимум покрытия тестами)
deploy/      docker-compose, Caddyfile, grafana/loki, blue-green скрипты
content/     контент-паки: варианты игры и ивентовые темы (картинки, звуки)
```

Правила: `game-core` не знает про Node/БД/сеть; api и worker — тонкие
адаптеры над `game-core`.

## Realtime (socket.io)

Один namespace, комнаты на игру (`game:<id>`). События (zod-типизированы в
`packages/shared`): `round:updated`, `board:updated`, `round:ended`,
`balance:updated`, `event:theme`, `error`.

- Авторизация: JWT в handshake-auth; комнату игрок занимает через `join`.
- Реконнект: клиент `reconnection: true` с backoff; после реконнекта —
  один REST-запрос `GET /rounds/active` для синхронизации состояния.
- Слабый интернет: heartbeat 15 s, фолбэк polling включён (отключить —
  только при появлении sticky sessions), в оффлайне UI не принимает прогнозы.

## Temporal: что воркфлоу, что нет

**Правило скоупа:** Temporal — только durable-логика с таймерами/ретраями.
HTTP-ручки и realtime — обычный api-сервис.

| Workflow                   | Что делает                                                                                                                                             | Долгота       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| `RoundWorkflow`            | спит до конца окна прогнозов → цикл итераций (activity начисляет очки, эмитит события) → финализация: победитель, выплаты через Wallet → `round:ended` | минуты        |
| `SeasonalEventWorkflow`    | таймер до старта → включить тему/флаги → середина: статистика → таймер до конца → выключить, отчёт вовлечённости                                       | недели        |
| `DailyLeaderboardSchedule` | Temporal Schedule (cron): в полночь фиксирует период, начисляет призы через Wallet                                                                     | ежедневно     |
| `PaymentCreditWorkflow`    | вебхук Stars → идемпотентное зачисление (уникальный charge_id), ретраи при сбоях                                                                       | секунды       |
| `ReminderWorkflow`         | напоминания о входе с учётом тихих часов                                                                                                               | по расписанию |

**Discipline (проверяет ревьюер-агент):**

1. Детерминизм: внутри workflow-кода запрещены `Date.now()`, `Math.random()`,
   любые I/O — только `workflow.sleep()`, `workflow.sideEffect()`, activities.
2. I/O (БД, Redis, Telegram API) — только в activities, с ретрай-политиками.
3. Версионирование: короткие workflow (`RoundWorkflow`, минуты) — деплой
   новой версии с drain старых воркеров; долгие (`SeasonalEventWorkflow`,
   недели) — менять только через `workflow.patched()` / versioned workflows.
4. Идемпотентность activities: `activityId`/ключ из бизнес-данных; повторный
   вызов не дублирует эффект.

Локальная разработка: `temporal server start-dev` (один процесс).
Прод: temporal-server + temporal-ui в docker-compose, БД — отдельная схема
того же Postgres.

## Схема данных (ключевое)

```sql
-- игроки
Customer(id uuid pk, telegram_user_id bigint unique, username, is_bot bool, created_at)
UserBalance(customer_id, currency_id, balance bigint)           -- минорные единицы!

-- журнал операций с балансом (append-only, источник истины)
LedgerEntry(id bigserial, customer_id, amount bigint, balance_after bigint,
            kind varchar,                                       -- Choice, Award, Purchase, Gift, Admin
            source_type, source_id, created_at)

-- игра: вариант («борда») = набор маскотов + своя конфигурация и тема
Game(id, slug unique, title, is_active, theme jsonb,
     config jsonb)          -- min_bet, max_bet, rtp_bps, iterations_count, timing,
                            -- points_rule {participation, win_per_award},
                            -- leaderboard_min_points (глобальный дефолт: 200)
Mascot(id, game_id fk, title, ticket, image_id, is_available)
BotSettings(game_id unique, enabled, bots_count, bet_min, bet_max,
            win_bias_bps,     -- вероятность, с которой бот «угадывает» победителя
            activity_window jsonb)
Round(id bigserial, game_id, state varchar,                     -- Choosing, Running, Finished
      choice_end_time, result_iterations_count, started_at, finished_at,
      workflow_id varchar)                                      -- связь с Temporal
RoundMascot(round_id, mascot_id, order_number, points, total_bet, users_count, is_win)
Choice(id bigserial, customer_id, round_id, mascot_id, amount bigint, award_amount bigint,
    is_win, idempotency_key unique, created_at)

-- очки для лидерборда (append-only; лидерборд = SUM по всем вариантам)
PointsEntry(id bigserial, customer_id, game_id, round_id, points int,
            reason varchar,                     -- Participation, Win
            created_at)

-- магазин/удержание (фаза 2)
Product(id, title, price_stars int, is_visible)
CustomerOrder(id, customer_id, product_id, status, created_at)
DailyReward(id, day_index, amount) / CustomerDailyReward(customer_id, claimed_day, claimed_at)
Season(id, starts_at, ends_at) / LeaderboardEntry(period, customer_id, score, rank)

-- сезонный движок (см. ниже)
SeasonalEvent(id, code unique, title, starts_at timestamptz, ends_at timestamptz, theme jsonb)
FeatureFlag(code pk, is_enabled bool, required_event_code varchar null, payload jsonb)
```

### Деньги — жёсткие правила

1. Баланс меняется **только** через `Wallet` (в api, поверх `game-core`):
   одна транзакция БД = впрогноз `LedgerEntry` + обновление баланса с
   проверкой `balance >= 0`. Из activity выплаты идут через ту же функцию.
2. Прогноз идемпотентна по `idempotency_key` (клиент генерирует UUID на действие).
3. Суммы и шансы считаются на сервере (`game-core`); клиент присылает только
   «на какого маскота» и `idempotency_key`.
4. Только целые минорные единицы (`bigint` в TS, `bigint`/`numeric` в PG).
   Никаких float.

## Сезонный движок

Принцип: **ивент = данные + флаги + контент-пак, а не код.** Релиз нужен
только для новой _категории_ механики (например, когда впервые появляется
сам механизм «подарков»).

1. **Календарь.** Таблица `SeasonalEvent` + `SeasonalEventWorkflow`:
   включение/выключение темы и флагов по таймерам; `event:theme` в realtime
   меняет оформление онлайн-игрокам на лету.
2. **Тема.** `GET /theme` отдаёт активную тему (или дефолтную). FE маппит её
   в CSS-переменные Tailwind. Слои приоритета: Telegram themeParams (день/ночь)
   → базовая тема варианта (`Game.theme`) → ивентовая тема (перекрывает обе).
3. **Ивент-фичи.** Каждая — модуль в `game-core` с `code` и `isActive()`
   (флаг включён И окно ивента активно). API проверяет перед отдачей
   ивентовых ручек. Примеры: `GiftFeature` (ежедневный подарок),
   `EasterEggFeature` (секретное действие → бонус).
4. **Kill switch.** Каждый ивент-функционал за `FeatureFlag`. Снять флаг =
   мгновенно выключить механику в проде без деплоя.
5. **Контент-пак.** `content/events/<code>/` — картинки/звуки через CDN,
   пути в `theme jsonb`. Пак заливается заранее, включается календарём.

Жизненный цикл ивента у агента — см. `03-agent-ops.md`.

## Авторизация

1. FE получает `initData` от Telegram, шлёт на `POST /auth/telegram`.
2. Backend проверяет HMAC-SHA256 (bot token, `node:crypto`) и свежесть
   `auth_date` (≤ 1 ч), находит/создаёт `Customer`, выдаёт JWT (TTL 24 h, jose).
3. Дальше — JWT в заголовке; для socket.io — в handshake-аве.
4. **При каждом входе пишем весь Telegram-контекст**: `tg_first_name`,
   `tg_last_name`, `tg_username`, `tg_language_code`, `tg_photo_url`,
   `tg_is_premium`, сырой объект user (`tg_raw`), `tg_auth_date`,
   `last_seen_at`. Геолокация — **по явному согласию** (Telegram
   requestLocation, иначе браузерная geolocation): `location_lat/lon`,
   точность, источник, время. Отказ — просто null, всё работает.
   Данные нигде в UI не отображаются (только хранение/аналитика).
5. Админские ручки (`/admin/*`) — Telegram-ID из whitelist.

## Платежи (Telegram Stars, фаза 2)

- Инвойс через Bot API (grammY, `sendInvoice`, currency `XTR`).
- Webhook `successful_payment` → `PaymentCreditWorkflow` → идемпотентно
  (уникальный `telegram_payment_charge_id`) → `Wallet.Credit(kind=Purchase)`.
- Повторная допрогноз вебхука безопасна по определению.

## Варианты игры («борды»)

Вариант = `Game`: фрукты, мультяшные зверушки, геометрические фигуры,
логотипы AI-компаний и т.д. Одна механика — разные наборы маскотов, темы
и настройки.

- **Лобби** — первый экран игры: карточки активных вариантов (тема, маскоты,
  онлайн в варианте). Игрок свободно переключается; баланс общий.
- **Изоляция:** раунды, лидерборды (опционально: общий или per-вариант),
  статистика — все ведутся по `game_id`. `RoundWorkflow` получает `gameId`
  при старте и всю конфигурацию читает из снапшота (детерминизм!).
- **Конфигурация варианта** (`Game.config`): лимиты прогнозов, RTP (в bps),
  число итераций, длительность фаз, включённость ботов.
- **Контент-пак варианта** — `content/variants/<slug>/`: картинки маскотов
  (WebP/AVIF), палитра, звуки. Создание нового варианта = контент + запись
  в БД через админку, без кода.
- **Боты-наполнители** (`BotSettings` per вариант): чтобы раунды не выглядели
  пустыми на малой аудитории. Настраиваются: количество, диапазон прогнозов,
  `win_bias_bps` (насколько бот «угадывает» — по умолчанию честный random),
  окно активности. Боты не получают реальных выплат: их прогнозы входят в призовой фонд
  по общим правилам, award бота остаётся в призовой фонде (рассчитывается в game-core).

## Админ-панель (`apps/admin`)

Отдельная сборка (код админки не попадает в бандл игрокам). Auth: Telegram
initData → whitelist `ADMIN_TELEGRAM_IDS` → JWT с admin-claim. Открывается
из бота командой `/admin` (Mini App deep-link).

**Разделы:**

| Раздел      | Что умеет                                                                            |
| ----------- | ------------------------------------------------------------------------------------ |
| Варианты    | CRUD `Game` + config, темы, вкл/выкл, порядок в лобби                                |
| Маскоты     | CRUD по вариантам: картинки, тикеты, доступность                                     |
| Раунды      | активные/история, состояние workflow, danger ops: force-finish, retry                |
| Ивенты      | календарь `SeasonalEvent`, редактор тем (цвета/тексты/ассеты), флаги и kill switches |
| Экономика   | daily rewards лестница, товары (Stars), спец-офферы                                  |
| Игроки      | поиск, профиль, история баланса, корректировка (kind=Admin, с причиной), бан         |
| Боты        | настройки `BotSettings` per вариант, ручной запуск/стоп пула                         |
| Уведомления | рассылка по Telegram-ID / сегментам, превью перед отправкой                          |
| Статистика  | дашборды (список ниже), выгрузка CSV                                                 |

**Статистика (rollup-подход):** сырые события живут в логах/таблицах;
`MetricDaily` (материализуется Temporal Schedule раз в сутки + on-demand
пересчёт за окно) — чтобы дашборды читались быстро. Набор метрик:

- _Аудитория:_ DAU/WAU/MAU, retention D1/D7/D30 по когортам, новые vs вернувшиеся,
  длительность сессий, CCU по часам (тепловая карта).
- _Игра:_ раунды/день, прогнозы на раунд, средний размер прогнозы, распределение
  выбора по маскотам (популярность), win-rate по маскотам (дрейф честности),
  фактический house edge vs конфиг (GGR), крупнейшие призи.
- _Экономика:_ обороты ledger по kind, суммарный баланс игроков (float),
  покупки Stars (кол-во/выручка), конверсия в платящих, ARPU/ARPPU,
  использование LossBack.
- _Удержание:_ claim-rate daily rewards, завершаемость задач, участие в
  лидербордах, рефералы (приглашённые/активированные).
- _Ивенты:_ usage фич (доля забравших подарок, % нашедших пасхалку),
  lift DAU в окне ивента vs базлайн до/после.
- _Техно-сводка:_ error rate, p95, failed workflows, фейлы вебхуков,
  штормы реконнектов (детали — в Grafana, в админке только сводка и ссылки).

**Правило безопасности:** все действия админки пишутся в `AuditLog`
(кто, что, когда, payload). Опасные операции (правка баланса, force-finish
раунда, kill workflow) — с обязательной причиной и подтверждением.
