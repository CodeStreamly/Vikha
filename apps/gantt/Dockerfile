# Vikha on the PM's Mac (OrbStack). Built from the repository root by apps/gantt/compose.yaml;
# Dockerfile.dockerignore next to this file lets in only what the chart needs. Never deployed to a server.

# 1. The page: the host script, the vendored design system, React and the fonts, exactly as pnpm-lock.yaml says.
FROM node:22-slim AS web
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/gantt/web/package.json apps/gantt/web/
RUN pnpm install --frozen-lockfile --filter vikha-web
COPY apps/gantt/web apps/gantt/web
COPY apps/gantt/design-system apps/gantt/design-system
RUN pnpm --filter vikha-web run build

# 2. The server: Python as locked in uv.lock, no dev group.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    UV_FROZEN=1 UV_NO_CACHE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/app/.venv
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.11.32 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY apps/gantt/pyproject.toml apps/gantt/
COPY packages/common/pyproject.toml packages/common/
RUN uv sync --package vikha --no-dev --no-install-workspace
COPY packages/common packages/common
COPY apps/gantt/gantt apps/gantt/gantt
RUN uv sync --package vikha --no-dev --no-editable
COPY --from=web /repo/apps/gantt/web/dist apps/gantt/web/dist
# The product's version, built in: the server answers it at /health (Docs/Stack.md → Versions).
COPY version.txt ./

ENV PATH=/app/.venv/bin:$PATH
WORKDIR /app/apps/gantt
RUN useradd --system --uid 10001 gantt && mkdir -p /data && chown gantt /data
USER gantt
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health', timeout=4)"
CMD ["python", "-m", "gantt"]
