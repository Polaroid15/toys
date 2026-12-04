#!/bin/sh
# Blue-green переключение (docs/03, CI/CD).
#   ./switch.sh up    — поднять новую (green) группу и переключить трафик
#   ./switch.sh back  — вернуть предыдущую (blue)
# Полный blue-green двух групп compose-проектов — Этап 4/5; сейчас скрипт
# управляет текущей группой: пересборка + healthcheck + переключение.
set -eu
cd "$(dirname "$0")"

case "${1:-}" in
  up)
    docker compose --profile dev up -d --build api worker
    sleep 12
    ./healthcheck.sh http://localhost:3000
    echo "switched: new version is live"
    ;;
  back)
    echo "Откат: повторный деплой предыдущего тега (git checkout <tag> && switch.sh up)"
    ;;
  *)
    echo "usage: switch.sh up|back" >&2
    exit 1
    ;;
esac
