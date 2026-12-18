#!/usr/bin/env bash
# Локальная игра в браузере с существующей базой альфы (миграции по 0011).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p deploy/data
if [[ ! -s deploy/data/guest.key ]]; then
  (umask 077; openssl rand -hex 32 >deploy/data/guest.key)
fi
export LOCAL_GUEST_SECRET="$(cat deploy/data/guest.key)"
compose=(docker compose -f deploy/docker-compose.yml -f deploy/compose.local.yml --profile dev)
pnpm --filter @toys/web build --outDir ../../deploy/data/local-web
# Локальная страница не должна ждать загрузки внешнего SDK Telegram.
sed '/telegram.org\/js\/telegram-web-app.js/d' deploy/data/local-web/index.html >deploy/data/local-web/index.local
mv deploy/data/local-web/index.local deploy/data/local-web/index.html
"${compose[@]}" build api worker
"${compose[@]}" up -d --no-recreate postgres redis temporal
db=("${compose[@]}" exec -T postgres psql -X -U toys -d toys -v ON_ERROR_STOP=1)
for i in {1..30}; do
  if "${db[@]}" -Atc 'SELECT 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
"${db[@]}" -c 'SELECT insured FROM choice LIMIT 0'
if [[ "$("${db[@]}" -Atc "SELECT to_regclass('alpha_day') IS NULL")" == t ]]; then
  (umask 077; "${compose[@]}" exec -T postgres pg_dump -U toys -d toys -Fc >"deploy/data/pre-alpha-$(date +%Y%m%d-%H%M%S).dump")
  cat packages/store/drizzle/0012_album.sql packages/store/drizzle/0013_alpha.sql | "${db[@]}" -1 -f -
fi
"${db[@]}" -1 -f - < packages/store/drizzle/0014_neuralogo.sql
"${db[@]}" -1 -f - < packages/store/drizzle/0015_neural_deck.sql
"${db[@]}" -1 -f - < deploy/olymp.sql
"${db[@]}" -1 -f - < packages/store/drizzle/0016_card_series.sql
"${db[@]}" -1 -f - < packages/store/drizzle/0017_tribune.sql
"${compose[@]}" up -d --no-deps api
for i in {1..60}; do
  if curl -fs http://127.0.0.1:3000/health/ready >/dev/null; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:3000/health/ready
"${compose[@]}" up -d --no-deps worker
curl -fsS http://127.0.0.1:3000/games >/dev/null
echo 'Открыть http://localhost:3000/#/game'
