#!/usr/bin/env bash
# Резервная копия БД (ledger — деньги). Держим 7 последних.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
FILE="backups/$(date +%F_%H%M).sql"
docker compose -f deploy/docker-compose.yml exec -T postgres pg_dump -U toys -d toys > "$FILE"
ls -1t backups/*.sql | tail -n +8 | xargs -r rm --
echo "✓ $FILE ($(du -h "$FILE" | cut -f1))"
