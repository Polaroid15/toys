#!/usr/bin/env bash
# Watchdog альфы: раз в 5 минут (launchd) проверяет api и туннель.
# При падении — ОДНО сообщение админу в Telegram (повтор — только после восстановления).
# Настройки в deploy/.env: ADMIN_TELEGRAM_IDS, TELEGRAM_BOT_TOKEN, TUNNEL_URL
set -uo pipefail
cd "$(dirname "$0")/.."
[ -f deploy/.env ] && source deploy/.env

STATE=/tmp/toys-watchdog.state   # up | down_api | down_tunnel
ADMIN_CHAT="${ADMIN_TELEGRAM_IDS%%,*}"
TOKEN="${TELEGRAM_BOT_TOKEN:-}"
TUNNEL="${TUNNEL_URL:-}"

alert() {
  [ -n "${TOKEN:-}" ] && [ -n "${ADMIN_CHAT:-}" ] && curl -s -m 10 \
    "https://api.telegram.org/bot${TOKEN}/sendMessage" \
    -d chat_id="${ADMIN_CHAT}" -d text="🐾 Toys Watchdog
$1" >/dev/null
}

fail() {
  local code="$1" msg="$2"
  if [ "${STATE:-up}" != "$code" ]; then
    echo "$code" > "$STATE"
    alert "⚠️ $msg"
  fi
  echo "$(date +%T) $code"
  exit 1
}

if ! curl -sf -m 10 http://localhost:3000/health/ready >/dev/null 2>&1; then
  fail "down_api" "API не отвечает. Подними стек: deploy/alpha-up.sh"
fi

if [ -n "$TUNNEL" ]; then
  if ! curl -sf -m 15 "$TUNNEL/health/ready" >/dev/null 2>&1; then
    fail "down_tunnel" "Туннель не отвечает — друзья видят ошибку. Перезапусти: cloudflared tunnel --url http://localhost:3000 и обнови menu button"
  fi
fi

if [ "${STATE:-up}" != "up" ]; then
  echo "up" > "$STATE"
  alert "✅ Восстановлено — альфа снова доступна"
fi
echo "$(date +%T) up"
