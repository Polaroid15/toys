#!/bin/sh
# Быстрый пульс (для cron-автоматизации дежурного).
# 0 = всё ок, 1 = есть проблема.
set -eu
BASE="${1:-http://localhost:3000}"

fail=0
for url in "$BASE/health/live" "$BASE/health/ready"; do
  body=$(curl -sf --max-time 10 "$url") || { echo "FAIL $url: connection failed"; fail=1; continue; }
  echo "$body" | grep -q '"status":"ok"' || { echo "FAIL $url: $body"; fail=1; }
done

# воркер жив (контейнер запущен и не в restart-loop)
cd "$(dirname "$0")"
state=$(docker compose --profile dev ps worker --format '{{.Status}}' 2>/dev/null || true)
echo "$state" | grep -qE "Up|Started" || { echo "FAIL worker: $state"; fail=1; }

# зависшие workflow (round старше 10 минут в non-finished — признак зависания)
stuck=$(docker compose exec -T postgres psql -U toys -d toys -tAc \
  "SELECT count(*) FROM round WHERE state <> 'finished' AND started_at < now() - interval '15 minutes'")
[ "${stuck:-0}" = "0" ] || { echo "FAIL stuck rounds: $stuck"; fail=1; }

[ "$fail" = "0" ] && echo "pulse: ok"
exit $fail
