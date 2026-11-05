# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# ---------------------------------------------------------
# Build-time placeholders only.
#
# Next.js may evaluate server modules while collecting page
# data during `next build`.
#
# These values are NOT runtime credentials.
# Runtime values are supplied by Docker Compose.
# ---------------------------------------------------------

ENV DATABASE_URL=postgresql://localhost:5432/build
ENV AUTH_URL=http://localhost:3000
ENV AUTH_SECRET=build-only-placeholder-not-for-runtime
ENV APP_URL=http://localhost:3000

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
