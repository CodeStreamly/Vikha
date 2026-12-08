# Vikha — the chart

A Gantt chart over a workspace's Jira project on the PM's Mac: milestones, the work under them, «Blocks» order, each
person's load, the problems, and the payments. Jira is read only; payments live in the chart's own PostgreSQL (a local Supabase stack), where
the page records money received (with the NBU rate of the day, an author and a comment).

**Where it runs:** only on the PM's Mac, in OrbStack, at **https://vikha.local** or **http://127.0.0.1:63200**
(the same container; the port is bound to this Mac only). It is never deployed: the
plan holds the PM's money.

## Start it

```
cd apps/gantt
cp .env.example .env   # once: the workspace (folders, Atlassian site, Jira project, calendar)
mkdir -p .secrets && openssl rand -base64 32 | tr -d '\n' > .secrets/db_password   # once: the database password
supabase start --workdir .          # once: the database, local Supabase (it comes back with OrbStack)
bash supabase/app-role.sh           # once per new stack: the app's role `vikha` with that password
docker compose up -d --build
docker compose exec gantt python -m gantt import-payments                 # once: the payments file in
open https://vikha.local
```

**The database** is the Postgres of a local Supabase stack run by the Supabase CLI under OrbStack
(`supabase/config.jsonc`: project `vikha`, Postgres 17, ports in Vikha's block: API 63221, Postgres 63222, Studio
http://127.0.0.1:63223, mail 63224; storage, edge functions and analytics off). Nothing goes to a cloud project. The
app and the backup join the stack's Docker network (`supabase_network_vikha`) and connect to `supabase_db_vikha` as
the role `vikha`: a login with no superuser, CREATEDB, CREATEROLE or BYPASSRLS, which owns our tables in `public`
and nothing else; Supabase's schemas (auth, storage, ...) stay Supabase's, and our tables get none of the grants
`anon` and `authenticated` get, so the Data API serves none of them. The schema is our numbered migrations
(`gantt/infrastructure/migrations`), applied by the app at start; the CLI's own migrations and seed are off.
`supabase stop --workdir .` stops the stack and keeps the data. **Never** `supabase db reset` or
`supabase stop --no-backup`: both destroy the data. The data moved here from the plain PostgreSQL 18 container on
8 Dec 2026 (VK-15); that container (`vikha-db-1`, stopped) and its volume `vikha_gantt-db` stay until the owner
removes them.

The first open pulls the whole Jira project (a minute or two); after that each open and each «Refresh» pulls only what changed.
`docker compose logs -f` shows what was pulled and every payment that could not be placed. Nothing has to stay open:
the containers read the chart's code from this checkout and pick up changes by themselves (the server restarts under
watchfiles, the page rebuilds under esbuild's watch); `up -d --build` again only when a lock file changes.

What it needs, all on this Mac (`compose.yaml` wires it):

| What                                        | Where it comes from                                                                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Atlassian account (Jira + Confluence, read) | `$VIKHA_SECRETS/confluence.env`, or `ATLASSIAN_EMAIL` / `ATLASSIAN_API_TOKEN` in `apps/gantt/.env`                                             |
| Time off calendar (optional)                | `TIME_OFF_ICS_URL` in `apps/gantt/.env`                                                                                                        |
| Payments                                    | the local Supabase's Postgres (`supabase_db_vikha`, schema `public`); imported once from `$VIKHA_FINANCE/payments.json`                        |
| Database password                           | `apps/gantt/.secrets/db_password` (ignored by git): the role `vikha`'s, a Docker secret                                                        |
| Daily backups                               | `$VIKHA_BACKUPS/gantt-<date>.dump` (`pg_dump` of `public`), the last 30 (never in git); restore: `compose.yaml`'s header                       |
| People and norms                            | `$VIKHA_TEAM/config.toml`; the folder is mounted read-only (a folder, so a `git pull` there does not leave the app pointing at a deleted file) |

`.env` is ignored by git; `.env.example` lists its keys.

## How it is built

Clean architecture on both sides; the layers are checked by `pnpm run quality` (import-linter, dependency-cruiser, fallow).

```
gantt/                      the server (Python)
  domain/                   plan.py, payments.py, team.py: the plan from the sources, pure (no I/O, no clock)
  application/              ports.py (what is needed from outside), refresh.py (the build), money.py (import,
                            money received, NBU rates)
  infrastructure/           atlassian.py (Jira pull into the cache, Confluence), database.py (PostgreSQL, migrations/),
                            nbu.py (NBU rates), files.py (config.toml, the payments file, clock)
  interface/http.py         the page, /api/plan, /api/refresh, /api/settings, /api/payments/<id>, /api/rates,
                            /api/errors (the page's error reports), /health; answering.py: JSON answers, request ids
  infrastructure/telemetry/ the only way a report leaves: JSON on stderr, OpenTelemetry when an endpoint is set
  main.py                   the composition root: environment -> adapters -> service -> server
web/src/                    the page (TypeScript)
  domain/plan.ts            the plan as GanttApp takes it, over the design system's types
  application/              ports.ts, loadPlan.ts (open, refresh)
  infrastructure/           httpPlanSource.ts (the server)
  presentation/ganttPage.ts mounts the design system's GanttApp; draws nothing of its own
  main.ts                   the composition root
design-system/              the Vikha design system, a published version, vendored as is (VERSION.json)
```

Atoms, molecules, organisms, views and tokens are the design system's (`design-system/index.d.ts` lists them). The
page adds no component of its own: ESLint fails any element created outside `presentation/`, and there only
GanttApp is mounted.

The look is the design system's and nothing else: a change of the design comes from Design as a new published
version (a `canvas-…` record in the design system's `dialogs/archive`), copied into `design-system/` unchanged.
Anything the build needs from the design is asked as a thread in the design system's `dialogs/`.

## Errors, logs and reports

- Every request has an id: the caller's `X-Request-Id` when it is safe (`[A-Za-z0-9._-]`, 8 to 64), else a new one;
  it comes back in `X-Request-Id`, and is in every log line (one JSON object per line on stderr) and every report.
- What the caller can fix is a 4xx `{"error": "<readable>"}`; Jira or the NBU failing is a 502 with a readable
  message; anything else is a 500 `{"error": "Something went wrong on the server", "code": "<request id>"}`. No body
  holds a stack trace.
- The unexpected (in a request, in any thread, in the server) goes to the ErrorReporter (`application/ports.py`),
  scrubbed of money, secrets and emails (`application/scrub.py`). The page sends what it catches to `/api/errors`.
- Reports are JSON lines on stderr; with `VIKHA_TELEMETRY_ENDPOINT` (an OTLP/HTTP traces URL) or the standard
  `OTEL_EXPORTER_OTLP_ENDPOINT` set, also OpenTelemetry spans (`OTEL_SERVICE_NAME`, vikha by default). Which service
  receives them is that endpoint alone.

## Tests

`uv run pytest -q` here (domain, use case, adapters, server, the repository rules) and
`pnpm --filter vikha-web test` at the root (the page). The quality gates: `Docs/Quality.md`. Test data is invented; the repository holds no client
money, and `tests/test_repository.py` fails if a payments file or money records get into git.
