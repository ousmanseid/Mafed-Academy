# syntax=docker/dockerfile:1
# Mafed Academy: the images of the web app, the API and the background worker, for amd64 and arm64.
#   docker build --target web|api|worker|migrate .
# See docs/DEPLOYMENT.md.

FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@12.21.0

# ---- Every package, once for all builds -----------------------------------------------------------------------------
FROM base AS packages
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,id=mafed-pnpm,target=/pnpm-store pnpm install --frozen-lockfile --store-dir /pnpm-store
COPY packages/shared packages/shared
RUN pnpm --filter @mafed/shared build

# ---- API and worker -------------------------------------------------------------------------------------------------
FROM packages AS server
COPY apps/api apps/api
COPY apps/worker apps/worker
RUN pnpm --filter @mafed/api exec prisma generate \
 && pnpm --filter @mafed/api build \
 && pnpm --filter @mafed/worker build
# Only what runs: no development packages. The database client is generated again inside the smaller folder.
RUN pnpm --filter @mafed/api --prod --legacy deploy /out/api \
 && pnpm --filter @mafed/worker --prod --legacy deploy /out/worker \
 && cd /out/api && rm -rf src test out build tsconfig* vitest* ../worker/src ../worker/test && /app/apps/api/node_modules/.bin/prisma generate

# ---- Web ------------------------------------------------------------------------------------------------------------
FROM packages AS web-build
COPY apps/web apps/web
# Written into the build: where the web server passes API requests on to (inside the container network).
ENV API_BASE_URL=http://api:4000/api/v1 MAFED_CONTAINER_BUILD=1 NEXT_TELEMETRY_DISABLED=1
# "true" only for the demo (deploy/demo): a yellow bar on every page.
ARG TEST_COPY=
ENV NEXT_PUBLIC_MAFED_TEST_COPY=$TEST_COPY
RUN pnpm --filter @mafed/web build

# Database changes only. Never part of a normal start.
FROM server AS migrate
WORKDIR /app/apps/api
ENV CHECKPOINT_DISABLE=1
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

# ---- Images ---------------------------------------------------------------------------------------------------------
FROM node:22-alpine AS runtime
RUN apk add --no-cache dumb-init && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production
ENTRYPOINT ["dumb-init", "--"]

FROM runtime AS api
COPY --from=server /out/api /app/apps/api
COPY scripts/backup-database.mjs /app/scripts/
RUN mkdir -p /app/storage /app/backups && chown node:node /app/storage /app/backups
WORKDIR /app/apps/api
USER node
ENV PORT=4000
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:4000/api/v1/health/live || exit 1
CMD ["node", "dist/main.js"]

FROM runtime AS worker
COPY --from=server /out/worker /app/apps/worker
# The worker uses the API's database client and mail library.
COPY --from=server /out/api/node_modules /app/apps/api/node_modules
WORKDIR /app/apps/worker
USER node
ENV WORKER_ALIVE_FILE=/tmp/mafed-worker-alive
# Healthy while a complete round of background work finished in the last 3 minutes.
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD node -e "process.exit(Date.now()-require('fs').statSync(process.env.WORKER_ALIVE_FILE).mtimeMs<180000?0:1)"
CMD ["node", "dist/main.js"]

# Last on purpose: a hosting site that builds this file without naming a target gets only the website, never "migrate".
FROM runtime AS web
COPY --from=web-build /app/apps/web/.next/standalone /app
COPY --from=web-build /app/apps/web/.next/static /app/apps/web/.next/static
COPY --from=web-build /app/apps/web/public /app/apps/web/public
WORKDIR /app/apps/web
USER node
ENV PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/login || exit 1
CMD ["node", "server.js"]
