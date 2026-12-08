# syntax=docker/dockerfile:1
# Catalog production image. Targets:
#   runtime  the web app (small; default)
#   tools    full workspace for one-off jobs (`pnpm db:migrate`, `pnpm seed`) and
#            the GitHub sync worker (deploy/docker-compose.yml, profile "github")
# Builds behind a TLS-inspecting proxy can pass its CA: --secret id=extra_ca,src=ca.crt
# Base image: --build-arg NODE_IMAGE=... (default node:22-bookworm-slim)

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base
# Prisma's query engine needs OpenSSL at build and run time. Slim images lack it;
# images that already have it (e.g. NODE_IMAGE=node:22-bookworm) skip the install.
RUN command -v openssl >/dev/null || ( \
  apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* )
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/github/package.json packages/github/
COPY packages/shared/package.json packages/shared/
COPY packages/analyzers/package.json packages/analyzers/
COPY packages/db/package.json packages/db/
COPY packages/db/prisma packages/db/prisma
RUN --mount=type=secret,id=extra_ca,required=false \
  if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
  corepack enable && pnpm install --frozen-lockfile

FROM deps AS tools
COPY . .
RUN --mount=type=secret,id=extra_ca,required=false \
  if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
  pnpm --filter @catalog/db generate \
  && NEXT_OUTPUT=standalone AUTH_DEV_MODE=0 pnpm --filter @catalog/web build
CMD ["pnpm", "db:migrate"]

FROM base AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=tools --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=tools --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
