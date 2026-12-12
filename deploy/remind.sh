#!/usr/bin/env bash
# Напоминания игрокам (opt-in, reminders_enabled=true, неактив 20+ часов).
# ВНИМАНИЕ: требует доступа к api.telegram.org (с этой сети он заблокирован —
# запускать на VPS или через VPN). Иначе сообщения не уйдут.
set -uo pipefail
cd "$(dirname "$0")/.."
[ -f deploy/.env ] && source deploy/.env
TOKEN="${TELEGRAM_BOT_TOKEN:-}"
[ -z "$TOKEN" ] && { echo "нет TELEGRAM_BOT_TOKEN"; exit 1; }
SINCE=$(date -u -d "20 hours ago" +%Y-%m-%dT%H:%M:%S 2>/dev/null || date -u -v-20H +%Y-%m-%dT%H:%M:%S)
USERS=$(docker compose -f deploy/docker-compose.yml exec -T postgres psql -U toys -d toys -tAc "
  SELECT c.telegram_user_id FROM customer c
  WHERE c.reminders_enabled = true AND NOT c.is_bot AND c.telegram_user_id > 1000000
    AND (c.reminders_last_sent IS NULL OR c.reminders_last_sent < CURRENT_DATE)
    AND COALESCE(c.last_seen_at, c.created_at) < TIMESTAMP '$SINCE'")
SENT=0
for CHAT in $USERS; do
  curl -s -m 10 "https://api.telegram.org/bot${TOKEN}/sendMessage" \
    -d chat_id="$CHAT" \
    -d text="🐾 В Toy сегодня 4 гонки, сюрприз дня и квест на 150 кэпсов. Твой стрик ждёт!" >/dev/null
  docker compose -f deploy/docker-compose.yml exec -T postgres psql -U toys -d toys -q -c \
    "UPDATE customer SET reminders_last_sent = CURRENT_DATE WHERE telegram_user_id=$CHAT" >/dev/null
  SENT=$((SENT+1))
done
echo "отправлено: $SENT"
