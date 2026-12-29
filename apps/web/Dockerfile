# ==============================================================================
# MAFED Academy SMIS — Next.js Web Portal Production Dockerfile
# Multi-stage optimized build with Next.js 14 Standalone Output
# ==============================================================================

# Stage 1: Build Dependencies & Compile Next.js
FROM node:20-alpine AS builder

WORKDIR /app
RUN npm install -g pnpm@9.0.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile

COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

# Written into the build: where the web server passes API requests on to.
ENV API_BASE_URL=http://api:4000/api/v1

WORKDIR /app
RUN pnpm --filter @mafed/shared build
RUN pnpm --filter @mafed/web build

# Stage 2: Production Minimal Runtime
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Same folders as in the workspace: pnpm links apps/web/node_modules to ../../node_modules and to packages/shared
COPY --chown=nextjs:nodejs --from=builder /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs --from=builder /app/packages/shared ./packages/shared
COPY --chown=nextjs:nodejs --from=builder /app/apps/web/node_modules ./apps/web/node_modules
COPY --chown=nextjs:nodejs --from=builder /app/apps/web/public ./apps/web/public
COPY --chown=nextjs:nodejs --from=builder /app/apps/web/.next ./apps/web/.next
COPY --chown=nextjs:nodejs --from=builder /app/apps/web/package.json /app/apps/web/next.config.* ./apps/web/

WORKDIR /app/apps/web

USER nextjs

EXPOSE 3000

ENV NEXT_TELEMETRY_DISABLED=1

CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
