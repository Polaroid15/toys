#!/usr/bin/env bash
# Альфа-запуск: собрать фронт → поднять стек → миграции → seed → healthcheck.
# Использование: deploy/alpha-up.sh   (из корня репо)
set -euo pipefail
cd "$(dirname "$0")/.."

echo "1/5 Сборка фронтa…"
pnpm --filter @toys/web build

echo "2/5 Поднятие стека…"
docker compose -f deploy/docker-compose.yml --profile dev up -d --build

echo "3/5 Ожидание postgres…"
until docker compose -f deploy/docker-compose.yml exec -T postgres pg_isready -U toys >/dev/null 2>&1; do sleep 2; done

echo "4/5 Миграции + seed…"
for f in packages/store/drizzle/*.sql; do
  docker compose -f deploy/docker-compose.yml exec -T postgres psql -U toys -d toys -v ON_ERROR_STOP=0 < "$f" >/dev/null || true
done
docker compose -f deploy/docker-compose.yml exec -T postgres psql -U toys -d toys < deploy/seed.sql >/dev/null

docker compose -f deploy/docker-compose.yml exec -T postgres psql -U toys -d toys -v ON_ERROR_STOP=1 <deploy/olymp.sql
docker compose -f deploy/docker-compose.yml exec -T postgres psql -U toys -d toys -v ON_ERROR_STOP=1 <packages/store/drizzle/0016_card_series.sql
docker compose -f deploy/docker-compose.yml exec -T postgres psql -U toys -d toys -v ON_ERROR_STOP=1 <packages/store/drizzle/0017_tribune.sql
echo "5/5 Healthcheck…"
for i in $(seq 1 30); do
  if curl -sf http://localhost:3000/health/ready >/dev/null; then break; fi
  sleep 2
done
curl -sf http://localhost:3000/health/ready >/dev/null || { echo "api не поднялся"; exit 1; }

echo
echo "✓ Альфа работает: http://localhost:3000"
echo "  Туннель: cloudflared tunnel --url http://localhost:3000"
echo "  Админка: http://localhost:3000/admin  (вход — Telegram, ADMIN_TELEGRAM_IDS)"
