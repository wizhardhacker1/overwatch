# syntax=docker/dockerfile:1.7

FROM node:22.14.0-bookworm-slim@sha256:1c18d9ab3af4585870b92e4dbc5cac5a0dc77dd13df1a5905cea89fc720eb05b AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && mkdir -p /data

FROM cgr.dev/chainguard/node@sha256:707831aeb4f176a0acc04436a846375386fed235be646d51828ba1cce53afa52 AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV OVERWATCH_DATA_DIR=/data

COPY --from=builder --chown=65532:65532 /app/public ./public
COPY --from=builder --chown=65532:65532 /app/.next/standalone ./
COPY --from=builder --chown=65532:65532 /app/.next/static ./.next/static
COPY --from=builder --chown=65532:65532 /app/config ./config
COPY --from=builder --chown=65532:65532 /app/docs ./docs
COPY --from=builder --chown=65532:65532 /app/scripts/reset-admin.mjs ./scripts/reset-admin.mjs
COPY --from=builder --chown=65532:65532 /app/scripts/reset-mfa.mjs ./scripts/reset-mfa.mjs
COPY --from=builder --chown=65532:65532 /app/node_modules/hash-wasm ./node_modules/hash-wasm
COPY --from=builder --chown=65532:65532 /data /data

USER 65532:65532
EXPOSE 3000
CMD ["server.js"]
