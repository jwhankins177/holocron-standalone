# syntax=docker/dockerfile:1.7
# Artwork is built independently of application code and version metadata.
FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS artwork
COPY scripts/artwork-deps/package.json scripts/artwork-deps/package-lock.json ./
RUN --mount=type=cache,id=s/9078afe8-6ce0-442d-9336-1f242e6220b6-/root/.npm,target=/root/.npm npm ci --include=dev --no-audit --no-fund
COPY scripts/build.mjs scripts/artwork-cache.mjs scripts/artwork-download.mjs ./scripts/
COPY public/catalog.json ./public/catalog.json
COPY public/battle/cards.json ./public/battle/cards.json
RUN --mount=type=cache,id=s/9078afe8-6ce0-442d-9336-1f242e6220b6-/cache/artwork,target=/cache/artwork,sharing=locked HOLOCRON_ART_CACHE=/cache/artwork HOLOCRON_SKIP_RAW_CACHE=1 node scripts/build.mjs --art-only

FROM base AS app-build
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=s/9078afe8-6ce0-442d-9336-1f242e6220b6-/root/.npm,target=/root/.npm npm ci --include=dev --no-audit --no-fund
COPY . .
# Bind artwork read-only to build a complete offline manifest, without
# copying the large artwork directory into the small application layer.
RUN --mount=type=bind,from=artwork,source=/app/dist/art,target=/artwork,ro HOLOCRON_MANIFEST_ART_DIR=/artwork node scripts/build.mjs --shell-only --require-artwork

FROM base AS production
ENV NODE_ENV=production
# Stable, large layer goes first; code and version changes only alter layers below.
COPY --link --from=artwork /app/dist/art ./dist/art
COPY --from=app-build /app/dist/ ./dist/
COPY --from=app-build /app/public/catalog.json ./public/catalog.json
COPY --from=app-build /app/package.json ./
COPY --from=app-build /app/server.mjs /app/cloud-server.mjs /app/sync-server.mjs /app/owner-gate.mjs /app/card-values.mjs ./
EXPOSE 8080
CMD ["node","cloud-server.mjs"]
