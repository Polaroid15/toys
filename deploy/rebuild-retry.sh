#!/bin/sh
# Ретрай пересборки образов (rate limit Docker Hub). Успех → recreate + healthcheck.
i=0
while [ $i -lt 40 ]; do
  i=$((i+1))
  if docker compose --profile dev build api worker > /tmp/toys_rebuild.log 2>&1; then
    echo "BUILD OK at $(date)"
    docker compose --profile dev up -d api worker
    sleep 12
    if ./healthcheck.sh http://localhost:3000; then
      echo "READY"
      exit 0
    fi
  else
    echo "attempt $i failed: $(tail -1 /tmp/toys_rebuild.log)"
    sleep 1800
  fi
done
echo "rebuild: not ready after retries"
exit 1
