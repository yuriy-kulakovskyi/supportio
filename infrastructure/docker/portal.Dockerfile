# syntax=docker/dockerfile:1.7
#
# supportio-portal API. Build context is the repository root, because the
# tool configs live in infrastructure/tools/portal-api and the code in the
# service folder; portal.Dockerfile.dockerignore lets in only what is needed.
#
# Two targets: `runtime` (default) serves the API; `migrate` runs
# `drizzle-kit migrate` once. drizzle-kit is a dev dependency, so migrating
# gets its own target instead of bloating the runtime image.

ARG PNPM_VERSION=10.16.0

# --- pnpm ------------------------------------------------------------------
FROM node:24-slim AS base
ARG PNPM_VERSION
RUN npm install --global pnpm@${PNPM_VERSION}
# Same layout as the repository, so the relative paths between the tool
# configs and the project hold.
WORKDIR /app/supportio-portal/api

# --- all dependencies, then the build --------------------------------------
FROM base AS build
COPY supportio-portal/api/package.json supportio-portal/api/pnpm-lock.yaml ./
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY infrastructure/tools/portal-api /app/infrastructure/tools/portal-api
COPY supportio-portal/api/tsconfig.json supportio-portal/api/tsconfig.build.json ./
COPY supportio-portal/api/src ./src
RUN pnpm build

# --- migrate (one-off) -----------------------------------------------------
FROM build AS migrate
COPY supportio-portal/api/drizzle ./drizzle
USER node
CMD ["pnpm", "db:migrate"]

# --- production dependencies -----------------------------------------------
FROM base AS prod-deps
COPY supportio-portal/api/package.json supportio-portal/api/pnpm-lock.yaml ./
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --store-dir /pnpm/store

# --- runtime ---------------------------------------------------------------
# No pnpm here: the app starts with plain node. Nest's build has already
# rewritten the path aliases, so dist needs no tsconfig.
FROM node:24-slim AS runtime
WORKDIR /app/supportio-portal/api
COPY --from=prod-deps /app/supportio-portal/api/node_modules ./node_modules
COPY --from=build /app/supportio-portal/api/dist ./dist
ENV NODE_ENV=production \
    PORT=3000
USER node
EXPOSE 3000
CMD ["node", "dist/main"]
