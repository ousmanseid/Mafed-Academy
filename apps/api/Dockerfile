# ==============================================================================
# MAFED Academy SMIS — NestJS API Production Dockerfile
# Multi-stage optimized build with Node.js 20 Alpine and non-root execution
# ==============================================================================

# Stage 1: Build Dependencies & Compile
FROM node:20-alpine AS builder

WORKDIR /app
RUN npm install -g pnpm@9.0.0

# Copy Monorepo manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/api/prisma ./apps/api/prisma/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source trees
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Generate Prisma Client & Build TypeScript
WORKDIR /app/apps/api
RUN pnpm prisma generate
WORKDIR /app
RUN pnpm --filter @mafed/shared build
RUN pnpm --filter @mafed/api build

# Stage 2: Production Minimal Runtime
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

# Install dumb-init for proper signal forwarding
RUN apk add --no-cache dumb-init

# Mount points for uploaded files and encrypted snapshots; a new volume takes over this ownership
RUN mkdir -p /app/storage /app/backups && chown node:node /app/storage /app/backups

# Use unprivileged node user
USER node

# Copy compiled artifacts & pruned dependencies
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/packages/shared ./packages/shared
COPY --chown=node:node --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --chown=node:node --from=builder /app/apps/api/dist ./apps/api/dist
COPY --chown=node:node --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --chown=node:node --from=builder /app/apps/api/prisma ./apps/api/prisma

WORKDIR /app/apps/api

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:4000/api/v1/health/live || exit 1

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/main.js"]
