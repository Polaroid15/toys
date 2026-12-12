# ALPHA.md — инструкция альфа-версии (стек на Mac + туннель)

Альфа для друзей в Telegram. Реальные Stars-платежи **выключены** фиче-флагом
`stars_payments=false` — кэпсы «нарисованные», кран в Магазине. Настоящая версия
(VPS + домен + настоящие кэпсы) — позже, см. READY_TO_LAUNCH.md.

## Запуск после перезагрузки Mac (3 команды)

```bash
deploy/alpha-up.sh                                              # фронт + стек + миграции + seed
/opt/homebrew/opt/cloudflared/bin/cloudflared tunnel --url http://localhost:3000   # туннель
```

1. Туннель напечатает URL вида `https://…trycloudflare.com` — **он меняется при каждом
   перезапуске туннеля**
2. BotFather → твой бот → `/setmenubutton` → вставить этот URL
3. Готово: друзья открывают бота → кнопка меню → игра

Стоп: `Ctrl+C` в туннеле + `docker compose -f deploy/docker-compose.yml down`
(данные в томах не теряются). Старт снова — `alpha-up.sh`.

## Игра

### Механики удержания (спринт 12.12)

- **Сюрприз дня** (лобби): случайный бонус 25–150 кэпсов, раз в сутки. Антифрод: ≤3 выдач/сутки на IP
- **Квест дня**: «сделай 3 прогноза» → +150 кэпсов (флаг `quests`)
- **Воскресение стрика**: пропустил день при стрике ≥3 → мега-кнопка «🔥 Верни стрик — 200» в лобби; стрик продолжается. Один раз на пропуск
- **Шеринг**: после победы — «По хвастаться друзьям» (результат + твой реферальный код)
- **Рефералка обеим сторонам**: новичку +300 кэпсов за первый выбор ≥50, пригласившему +200. Антифрод: ≤3/сутки, запрет при совпадении IP за 7 дней
- **Напоминания**: toggle в Профиле (opt-in). Отправка — после переезда на хостинг с доступом к api.telegram.org (с этой сети Telegram заблокирован)
- Юридический акцепт при первом входе: 18+, кэпсы без стоимости (docs/legal/terms-ru.md)


- 4 варианта: Фрукты (RICH — 8 игрушек, приз крупнее), Зверушки и Нейронки
  (EASY — 5 из 8, угадать проще), Фигуры (NORM — приз у тройки лидеров)
- Одна игрушка на раунд; докинуть выбранной можно, на других — нет
- Ставка: клик по колонне → сумма → «Поддержать». Режимы меняются в админке

## Кэпсы в альфе

- Подарок за первый вход — **1000**
- Магазин → «Получить до 500», если баланс < 200, раз в сутки
- Кнопка «+» в игре ведёт в Магазин (покупка настоящих кэпсов выключена)

## Админка

`<туннель>/admin` — вход через Telegram. Твой ID должен быть в `ADMIN_TELEGRAM_IDS`:

```bash
echo "ADMIN_TELEGRAM_IDS=<твой_id>" >> deploy/.env
ALLOW_DEV_AUTH=false docker compose -f deploy/docker-compose.yml up -d api
```

Умеет: вкл/выкл вариантов и игрушек, параметры раунда (окно, ротация, подиум,
RTP), боты, флаги (платежи/кран/подарки — мгновенно, без деплоя), ивенты,
аудит, статистика, force-finish зависшего раунда.

## Бэкапы (ledger — это деньги)

```bash
deploy/backup.sh     # pg_dump → backups/, хранит 7 копий
```
Запускай раз в день. Восстановление: `cat backups/<файл> | docker compose exec -T postgres psql -U toys -d toys`.

## Проверка живости

`https://<туннель>/health/ready` → `{"status":"ok","checks":{"postgres":"ok"}}`.
Логи: `docker compose -f deploy/docker-compose.yml logs --since 30m api worker`.

## Известные нюансы

- **URL туннеля меняется** при каждом перезапуске cloudflared → обнови menu button в BotFather
- Постоянный домен появится на этапе VPS (см. READY_TO_LAUNCH.md)
- Docker build падает с «Keychain Error» в фоновых процессах → собирать с изолированным
  конфигом: `mkdir -p /tmp/docker-cfg && echo '{"auths":{},"cliPluginsExtraDirs":["'"$HOME"'/.docker/cli-plugins"]}' > /tmp/docker-cfg/config.json && DOCKER_HOST="unix://$HOME/.orbstack/run/docker.sock" docker --config /tmp/docker-cfg compose -f deploy/docker-compose.yml build api`
- Локальная разработка на :5173 требует dev-входа: временно
  `ALLOW_DEV_AUTH=true docker compose -f deploy/docker-compose.yml up -d api`

## Зависимость от Mac (важно!)

Вся игра живёт на этом MacBook: закрыл крышку / выключил / остановил OrbStack /
пропал интернет → **игра недоступна у всех**. Данные при этом не теряются (тома OrbStack).

- Держи Mac на зарядке и с открытой крышкой, либо `sudo pmset -a disablesleep 1`
  (вернуть: `sudo pmset -a disablesleep 0`)
- После перезагрузки: контейнеры поднимутся сами, но **туннель надо запустить заново**
  (`cloudflared tunnel --url http://localhost:3000`) — и URL сменится → обнови menu button в BotFather
- Стабильный адрес без своего домена даёт ngrok (бесплатный статический поддомен)

## Переход на «настоящую» версию (когда альфа устаканится)

1. VPS + домен, TLS; `stars_payments` → on в админке
2. `TELEGRAM_WEBHOOK_SECRET` + setWebhook на бота
3. Живой тест оплаты Stars (1–5 кэпсов) на реальных деньгах
4. Мониторинг (Grafana в full-профиле) и k6-дым (`deploy/k6/rounds.js`)
