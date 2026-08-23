# JobRadar Dashboard — Next.js standalone production image
# === Deps stage ===
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN corepack enable && pnpm fetch

# === Build stage ===
FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/dashboard ./apps/dashboard
# Standalone output traces only what it needs; workspace deps are not required.
RUN corepack enable && pnpm install --frozen-lockfile --filter @job-radar/dashboard... --ignore-scripts
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT_STANDALONE=true
RUN pnpm --filter @job-radar/dashboard build

# === Production stage ===
FROM node:24-alpine AS production
WORKDIR /app
RUN apk add --no-cache wget && addgroup -S appgroup && adduser -S appuser -G appgroup
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=builder --chown=appuser:appgroup /app/apps/dashboard/.next/standalone ./
COPY --from=builder --chown=appuser:appgroup /app/apps/dashboard/.next/static ./apps/dashboard/.next/static
COPY --from=builder --chown=appuser:appgroup /app/apps/dashboard/public ./apps/dashboard/public
USER appuser
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/login || exit 1
CMD ["node", "apps/dashboard/server.js"]
