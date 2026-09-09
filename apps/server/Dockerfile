# === Build stage ===
FROM node:24-alpine AS builder
WORKDIR /app
RUN apk add --no-cache libc6-compat python3 make g++
# tsconfig.base.json is required: every package tsconfig extends "../../tsconfig.base.json",
# so without it `pnpm build` dies at the first package with TS5083.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages ./packages
COPY apps/server/package.json ./apps/server/package.json
# corepack, not `npm i -g pnpm`: package.json pins packageManager, and a
# globally-installed pnpm 10 cannot verify that pin, failing the build with
# ERR_PNPM_PNPM_ENGINE_IDENTITY_UNVERIFIABLE. Matches apps/dashboard/Dockerfile.
RUN corepack enable && pnpm install --frozen-lockfile
COPY apps/server ./apps/server
RUN pnpm build

# === Production stage ===
FROM node:24-alpine AS production
WORKDIR /app
RUN apk add --no-cache wget curl ca-certificates && \
    addgroup -S appgroup && adduser -S appuser -G appgroup
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages ./packages
COPY apps/server/package.json ./apps/server/package.json
RUN corepack enable && pnpm install --frozen-lockfile --prod
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/packages/core/dist ./packages/core/dist
COPY --from=builder /app/packages/config/dist ./packages/config/dist
COPY --from=builder /app/packages/database/dist ./packages/database/dist
# SQL migration files must ship with the image (migrator reads ../migrations).
COPY --from=builder /app/packages/database/migrations ./packages/database/migrations
COPY --from=builder /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder /app/packages/observability/dist ./packages/observability/dist
RUN chown -R appuser:appgroup /app
USER appuser
ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
EXPOSE 3000
CMD ["node", "apps/server/dist/server.js"]
