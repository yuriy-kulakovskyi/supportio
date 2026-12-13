# syntax=docker/dockerfile:1.7
#
# supportio-portal web: the built React portal, served by nginx, which also
# proxies /api/ to the portal API. One origin for both, because login keeps
# the session in a first-party SameSite=Strict cookie and the app calls /api.
# Build context is the repository root (the tool configs live in
# infrastructure/tools/portal-web); portal-web.Dockerfile.dockerignore lets in
# only what the build needs.

ARG PNPM_VERSION=10.16.0

# --- build -----------------------------------------------------------------
FROM node:24-slim AS build
ARG PNPM_VERSION
RUN npm install --global pnpm@${PNPM_VERSION}
# Same layout as the repository, so the relative paths between the tool
# configs and the project hold.
WORKDIR /app/supportio-portal/web
COPY supportio-portal/web/package.json supportio-portal/web/pnpm-lock.yaml ./
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY infrastructure/tools/portal-web /app/infrastructure/tools/portal-web
COPY supportio-portal/web/tsconfig.json ./
COPY supportio-portal/web/src ./src
COPY supportio-portal/web/favicon.svg ./favicon.svg
# Baked into the bundle at build time, so one image per environment. Both are
# public (they are in the login link anyway); dev mode sends Alt Auth's
# redirect to the project's dev URL and must stay off in production.
ARG ALT_AUTH_SOFTWARE_ALIAS=supportio
ARG ALT_AUTH_LOGIN_URL=
ARG ALT_AUTH_DEV_MODE=false
ENV ALT_AUTH_SOFTWARE_ALIAS=${ALT_AUTH_SOFTWARE_ALIAS} \
    ALT_AUTH_LOGIN_URL=${ALT_AUTH_LOGIN_URL} \
    ALT_AUTH_DEV_MODE=${ALT_AUTH_DEV_MODE}
RUN pnpm build

# --- runtime ---------------------------------------------------------------
# The unprivileged nginx runs as uid 101 on port 8080, so the pod can run
# without root. Its entrypoint renders the template's ${API_UPSTREAM}.
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY infrastructure/docker/portal-web.nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/supportio-portal/web/dist /usr/share/nginx/html
ENV API_UPSTREAM=http://portal-api:3000
EXPOSE 8080
