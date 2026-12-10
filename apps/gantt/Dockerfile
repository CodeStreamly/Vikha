# Vikha on the PM's Mac (OrbStack). Built from the repository root by apps/gantt/compose.yaml;
# Dockerfile.dockerignore next to this file lets in only what the chart needs. Never deployed to a server.
#
# Build arguments, given by scripts/checks/image.sh and compose.yaml (from .env):
#   VIKHA_BUILD    the short commit the image is built from; answered at /health as `build`
#   VIKHA_VERSION  the product's version (version.txt); with the commit, the image's version label <version>+<sha>

# 1. The workspace's manifests, for installs exactly as pnpm-lock.yaml says.
FROM node:24-slim AS deps
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/gantt/web/package.json apps/gantt/web/
COPY apps/gantt/server/package.json apps/gantt/server/
COPY packages/domain/package.json packages/domain/

# 2. The page: the host script, the vendored design system, React and the fonts.
FROM deps AS web
RUN pnpm install --frozen-lockfile --filter vikha-web...
COPY packages/domain/src packages/domain/src
COPY apps/gantt/web apps/gantt/web
COPY apps/gantt/design-system apps/gantt/design-system
RUN pnpm --filter vikha-web run build

# 3. The server's run-time packages only, no test or lint tool.
FROM deps AS server
RUN pnpm install --frozen-lockfile --prod --filter vikha-server...

# 4. The server: TypeScript run by Node as it is (type stripping), the shared domain beside it, the built page.
FROM node:24-slim
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=server /repo/node_modules node_modules
COPY --from=server /repo/apps/gantt/server/node_modules apps/gantt/server/node_modules
COPY packages/domain/package.json packages/domain/
COPY packages/domain/src packages/domain/src
COPY apps/gantt/server/package.json apps/gantt/server/
COPY apps/gantt/server/migrations apps/gantt/server/migrations
COPY apps/gantt/server/src apps/gantt/server/src
COPY --from=web /repo/apps/gantt/web/dist apps/gantt/web/dist
# The product's version, built in: the server answers it at /health (Docs/Stack.md → Versions).
COPY version.txt ./
ARG VIKHA_BUILD=""
ARG VIKHA_VERSION=""
ENV VIKHA_BUILD=${VIKHA_BUILD} NODE_ENV=production
LABEL org.opencontainers.image.version="${VIKHA_VERSION}+${VIKHA_BUILD}" \
      org.opencontainers.image.revision="${VIKHA_BUILD}"

WORKDIR /app/apps/gantt/server
RUN useradd --system --uid 10001 gantt && mkdir -p /data && chown gantt /data
USER gantt
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/main.ts"]
