# Vikha on the PM's Mac (OrbStack). Built from the repository root by apps/gantt/compose.yaml;
# Dockerfile.dockerignore next to this file lets in only what the chart needs. Never deployed to a server.
#
# Build arguments, given by scripts/checks/image.sh and compose.yaml (from .env):
#   VIKHA_BUILD    the short commit the image is built from; answered at /health as `build`
#   VIKHA_VERSION  the product's version (version.txt); with the commit, the image's version label <version>+<sha>
#
# Every `FROM node:` names the release in .node-version, which the gate runs on too (scripts/checks/node_release.py): a
# newer Node comes in by that file and these lines together, never by a build alone.

# 1. The workspace's manifests, for installs exactly as pnpm-lock.yaml says.
FROM node:26.15.1-slim AS deps
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Node ships no Corepack since 25: pnpm comes from npm, at the version `packageManager` in package.json names.
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"
COPY apps/gantt/web/package.json apps/gantt/web/
COPY apps/gantt/server/package.json apps/gantt/server/
COPY packages/domain/package.json packages/domain/

# 2. The page: the host script, the vendored design system, React and the fonts.
FROM deps AS web
RUN pnpm install --frozen-lockfile --filter vikha-web...
COPY packages/domain/src packages/domain/src
COPY apps/gantt/web apps/gantt/web
COPY apps/gantt/design-system apps/gantt/design-system
# The page carries the version, commit and moment it was built from: an open page tells the server's newer version
# from its own, and «About Vikha» names the page's own build.
COPY version.txt ./
ARG VIKHA_BUILD=""
ARG VIKHA_BUILT_AT=""
RUN VIKHA_BUILD="${VIKHA_BUILD}" VIKHA_BUILT_AT="${VIKHA_BUILT_AT}" pnpm --filter vikha-web run build

# 3. The server's run-time packages only, no test or lint tool.
FROM deps AS server
RUN pnpm install --frozen-lockfile --prod --filter vikha-server...

# 4. pg_dump, which saves all of the copy's data to the file its owner asks for (src/infrastructure/dataFiles.ts): of
# PostgreSQL's own major version, since an older one refuses a newer server. Its package brings Perl with it, five times
# its own size, for commands the server never runs, so the server's image takes the one program out of it.
FROM node:26.15.1-slim AS dump
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client-17

# 5. The server: TypeScript run by Node as it is (type stripping), the shared domain beside it, the built page; and
# pg_dump with the libraries it is linked to, run once so that a missing one fails the build and not a save.
FROM node:26.15.1-slim AS runtime
RUN apt-get update && apt-get upgrade -y \
  && apt-get install -y --no-install-recommends libpq5 liblz4-1 libzstd1 zlib1g \
  && rm -rf /var/lib/apt/lists/*
COPY --from=dump /usr/lib/postgresql/17/bin/pg_dump /usr/local/bin/pg_dump
RUN pg_dump --version
WORKDIR /app
COPY --from=server /repo/node_modules node_modules
COPY --from=server /repo/apps/gantt/server/node_modules apps/gantt/server/node_modules
COPY packages/domain/package.json packages/domain/
COPY packages/domain/src packages/domain/src
COPY apps/gantt/server/package.json apps/gantt/server/
COPY apps/gantt/supabase/migrations apps/gantt/supabase/migrations
COPY apps/gantt/server/src apps/gantt/server/src
COPY --from=web /repo/apps/gantt/web/dist apps/gantt/web/dist
# The product's version, built in: the server answers it at /health (.claude/rules/versioning/).
COPY version.txt ./
ARG VIKHA_BUILD=""
ARG VIKHA_VERSION=""
ARG VIKHA_BUILT_AT=""
ENV VIKHA_BUILD=${VIKHA_BUILD} VIKHA_BUILT_AT=${VIKHA_BUILT_AT} NODE_ENV=production
LABEL org.opencontainers.image.version="${VIKHA_VERSION}+${VIKHA_BUILD}" \
      org.opencontainers.image.revision="${VIKHA_BUILD}"

WORKDIR /app/apps/gantt/server
# uid and gid 10001: deploy/install.sh gives a copy's secrets to these numbers.
RUN groupadd --system --gid 10001 gantt && useradd --system --uid 10001 --gid 10001 gantt \
  && mkdir -p /data && chown gantt:gantt /data
USER gantt
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/main.ts"]

# 6. A copy's updater (`--target updater`, pushed as <version>-updater): the same server run as `updater`, with the
# Docker CLI and its compose plugin (static binaries from the official docker image), curl, and the upgrade script
# it runs. It runs as root: it alone is given the Docker socket, which is root's on this machine anyway.
FROM docker:29.10.2-cli AS docker-cli

FROM runtime AS updater
USER root
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker-cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
COPY deploy/upgrade.sh /app/deploy/upgrade.sh
COPY scripts/backups.sh /app/deploy/backups.sh
# The bundle a release attaches to its GitHub release (scripts/bundle.sh), for an edge build that has none (#374):
# upgrade.sh takes it out of the new updater's image. Its .env.example keeps @VERSION@, which upgrade.sh fills; its
# install-vikha.sh keeps it too, and so installs nothing: there is no release of that version.
COPY deploy/compose.yaml deploy/upgrade.sh deploy/install-vikha.sh deploy/install-checks.sh \
  deploy/install-from.sh deploy/install.sh deploy/INSTALL.md deploy/.env.example /app/deploy/bundle/
COPY scripts/backups.sh /app/deploy/bundle/backups.sh
COPY deploy/upgrades /app/deploy/upgrades
RUN { printf '{"releases":['; sep=''; for file in /app/deploy/upgrades/*.json; do \
      printf '%s' "${sep}"; cat "${file}"; sep=','; done; printf ']}\n'; } > /app/deploy/bundle/upgrade-manifest.json \
  && chmod 755 /app/deploy/bundle/upgrade.sh /app/deploy/bundle/install.sh
EXPOSE 8090
HEALTHCHECK NONE
CMD ["node", "src/main.ts", "updater"]

# The default target: the app.
FROM runtime
