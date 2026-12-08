# Vekha — the chart

A Gantt chart over a workspace's Jira project on the PM's Mac: milestones, the work under them, «Blocks» order, each
person's load, the problems, and the payments. Jira is read only; payments live in the chart's own PostgreSQL, where
the page records money received (with the NBU rate of the day, an author and a comment).

**Where it runs:** only on the PM's Mac, in OrbStack, at **https://vekha.local** or **http://127.0.0.1:63200**
(the same container; the port is bound to this Mac only). It is never deployed: the
plan holds the PM's money.

## Start it

```
cd apps/gantt
cp .env.example .env   # once: the workspace (folders, Atlassian site, Jira project, calendar)
mkdir -p .secrets && openssl rand -base64 32 | tr -d '\n' > .secrets/db_password   # once: the database password
docker compose up -d --build
docker compose exec gantt python -m gantt import-payments                 # once: the payments file in
open https://vekha.local
```

The first open pulls the whole Jira project (a minute or two); after that each open and each «Обновить» pulls only what changed.
`docker compose logs -f` shows what was pulled and every payment that could not be placed. Nothing has to stay open:
the containers read the chart's code from this checkout and pick up changes by themselves (the server restarts under
watchfiles, the page rebuilds under esbuild's watch); `up -d --build` again only when a lock file changes.

What it needs, all on this Mac (`compose.yaml` wires it):

| What                                        | Where it comes from                                                                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Atlassian account (Jira + Confluence, read) | `$VEKHA_SECRETS/confluence.env`, or `ATLASSIAN_EMAIL` / `ATLASSIAN_API_TOKEN` in `apps/gantt/.env`                                             |
| Time off calendar (optional)                | `TIME_OFF_ICS_URL` in `apps/gantt/.env`                                                                                                        |
| Payments                                    | our PostgreSQL (`db`, volume `gantt-db`); imported once from `$VEKHA_FINANCE/payments.json`                                                    |
| Database password                           | `apps/gantt/.secrets/db_password` (ignored by git), a Docker secret                                                                            |
| Daily backups                               | `$VEKHA_BACKUPS/gantt-<date>.dump`, the last 30 (never in git)                                                                                 |
| People and norms                            | `$VEKHA_TEAM/config.toml`; the folder is mounted read-only (a folder, so a `git pull` there does not leave the app pointing at a deleted file) |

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
  interface/http.py         the page, /api/plan, /api/refresh, /api/settings, /api/payments/<id>, /api/rates, /health
  main.py                   the composition root: environment -> adapters -> service -> server
web/src/                    the page (TypeScript)
  domain/plan.ts            the plan as GanttApp takes it, over the design system's types
  application/              ports.ts, loadPlan.ts (open, refresh)
  infrastructure/           httpPlanSource.ts (the server)
  presentation/ganttPage.ts mounts the design system's GanttApp; draws nothing of its own
  main.ts                   the composition root
design-system/              the Vekha design system, a published version, vendored as is (VERSION.json)
```

Atoms, molecules, organisms, views and tokens are the design system's (`design-system/index.d.ts` lists them). The
page adds no component of its own: ESLint fails any element created outside `presentation/`, and there only
GanttApp is mounted.

The look is the design system's and nothing else: a change of the design comes from Design as a new published
version (a `canvas-…` record in the design system's `dialogs/archive`), copied into `design-system/` unchanged.
Anything the build needs from the design is asked as a thread in the design system's `dialogs/`.

## Tests

`uv run pytest -q` here (domain, use case, adapters, server, the repository rules) and
`pnpm --filter vekha-web test` at the root (the page). The quality gates: the root README. Test data is invented; the repository holds no client
money, and `tests/test_repository.py` fails if a payments file or money records get into git.
