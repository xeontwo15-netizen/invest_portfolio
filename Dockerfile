# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Next.js 14 (standalone) на Yandex Cloud Compute VM.
#   docker build -t invest-tracker .
#   docker run -p 3000:3000 --env-file .env invest-tracker
#
# Миграции НЕ накатываются в runtime-образе (prisma CLI туда не попадает) —
# их запускает отдельный job: npx prisma migrate deploy.
# ---------------------------------------------------------------------------

# ---------- 1. dependencies ----------
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

COPY package.json package-lock.json* ./
COPY prisma ./prisma
# postinstall = prisma generate, поэтому схема копируется до install.
# package-lock.json должен быть закоммичен (npm install --package-lock-only).
RUN if [ -f package-lock.json ]; then npm ci --ignore-scripts; else npm install --ignore-scripts; fi \
 && npx prisma generate

# ---------- 2. build ----------
FROM node:20-alpine AS builder
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Секретов на этапе сборки нет: lib/env.ts подставляет заглушки в
# phase-production-build, поэтому next build не требует DATABASE_URL.
RUN npm run build

# ---------- 3. runtime ----------
FROM node:20-alpine AS runner
WORKDIR /app

RUN apk add --no-cache openssl \
 && addgroup -g 1001 -S nodejs \
 && adduser -S nextjs -u 1001

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# standalone: server.js + только нужные node_modules
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Схема и query-engine Prisma должны быть в образе: контейнер ходит в БД
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma/client ./node_modules/@prisma/client

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
