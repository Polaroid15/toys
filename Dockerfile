# Один образ на api/worker: APP=<api|worker> (см. deploy/docker-compose.yml)
# Этап 0: простота > размер образа (tsx-рантайм, полный node_modules).
# Оптимизация (esbuild-bundle, prune) — Этап 5.
# Зеркало public.ecr.aws (Docker Hub rate limit metadata-запросов); можно вернуть на node:24-slim
FROM public.ecr.aws/docker/library/node:24-slim

RUN corepack enable

WORKDIR /toys

COPY pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/game-core/package.json packages/game-core/package.json
COPY packages/store/package.json packages/store/package.json

RUN pnpm install --frozen-lockfile=false

COPY . .

ARG APP=api
ENV APP=${APP}
ENV CONTENT_DIR=/toys/content

CMD ["sh", "-c", "case $APP in api) exec tsx apps/api/src/server.ts;; worker) exec tsx apps/worker/src/worker.ts;; *) echo 'APP must be api|worker' >&2; exit 1;; esac"]
