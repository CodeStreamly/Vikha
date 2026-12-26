# Vikha — the chart

The app: its server (`server/`), its page (`web/`) and the design system the page is drawn with (`design-system/`).
What Vikha is for a person: the root `README.md`. How it behaves is the code: each file says what it holds in its own
TSDoc, a product decision is a rule in `.claude/rules/product/`, and this file retells neither
(`.claude/rules/agents/one-source.md`). It says only how the app is run in development.

**Where it runs:** only on the PM's Mac, in OrbStack, at **https://vikha-dev.local**, the address to open; each
workspace then opens at its own under it (`https://acme.vikha-dev.local`). The app answers no other host name:
OrbStack's automatic `<service>.vikha-dev.orb.local` names are not addresses of the app
(`web.vikha-dev.orb.local` is the page builder and serves nothing). `127.0.0.1:63200`, bound to this Mac only, is
for scripts and checks. It is never deployed: the plan holds the PM's money. A team's own copy has its own address
(`deploy/README.md`).

## Start it

Development, on the demo studio a workspace started from the example holds (invented), from the repository root:

```
cp apps/gantt/.env.example apps/gantt/.env   # once: development's .env points at .workspace/, no company folder
bash scripts/seed.sh                         # the steps below, on an empty database
open https://vikha-dev.local                 # sign in, name the workspace, «Start from the example»
```

`scripts/seed.sh` runs only where `.env` is development's (`VIKHA_TEAM=./.workspace/team`) and Docker is this
machine's, and does, from `apps/gantt`:

```
mkdir -p .secrets && openssl rand -base64 32 | tr -d '\n' > .secrets/db_password   # once: the database password
supabase start --workdir .          # once: the database, local Supabase (it comes back with OrbStack)
bash supabase/app-role.sh           # once per new stack: the app's role `vikha` with that password
docker compose up -d --build
```

**Starting the demo over.** When the database already holds the app's tables, `scripts/seed.sh` shows how many rows
each has and deletes nothing until `replace` is typed. Then it stops the app, writes a dump
(`$VIKHA_BACKUPS/gantt-<date>-<time>-before-seed.dump`), drops everything the role `vikha` owns and the task copies in
the app's volume, and starts the app empty: the next to sign in is asked to make its first workspace. To start the app
with its data as it is, use `docker compose up -d` instead. The dump goes back in three steps from the repository's
root: `docker compose -f apps/gantt/compose.yaml stop`, `supabase db reset --workdir apps/gantt` and
`bash scripts/restore.sh <that dump>`.

**A checkout from before the demo** (its `.env` says `VIKHA_TEAM=./seed/team`) still starts with `docker compose up -d`
and keeps its workspace: the database holds the team, the payments and its settings, and the task copy is in the app's
volume. `scripts/seed.sh` and the stage `dev-env` name the lines to change: `VIKHA_TEAM=./.workspace/team` and
`VIKHA_FINANCE=./.workspace/finance`. The old workspace then still opens, until `scripts/seed.sh` replaces it.

**Signing in.** «Sign in with Google» goes through the local Supabase stack's Auth (`supabase/config.jsonc` →
`auth.external.google`; the client's secret is `VIKHA_GOOGLE_SIGN_IN_SECRET` in `supabase/.env.local`, which git
ignores). The first Google account to sign in after `scripts/seed.sh` makes the workspace, and owns it in the
example's PM's seat. The server's settings for sign-in are set in `compose.yaml`. When the account does not get in any
more, `docker compose exec gantt node src/main.ts open-by-name acme "Ola Berg"` lets that name open the workspace at
`acme.` as its owner (`server/src/interface/openByNameCommand.ts`).

**An agent** (Claude Code, or any MCP client) works in the copy through `/mcp`. The client is added with the address
alone and the person allows it in the copy's consent window. A client that cannot sign in with OAuth uses the
workspace's key instead, which its owner issues in Settings → AI and agents → Agent key. The command `agent-key` issues
one too, for the copy's first workspace or for the one named after it by the first part of its address (`agent-key
acme`), and says it once (a new one replaces the last):

```
docker compose exec gantt node src/main.ts agent-key
claude mcp add --transport http vikha https://vikha-dev.local/mcp --header "Authorization: Bearer <key>"
```

A team's own data never goes through this checkout: its copy runs a released image from `deploy/`
(`deploy/README.md`).

**The database** is the Postgres of a local Supabase stack run by the Supabase CLI under OrbStack
(`supabase/config.jsonc`: project `vikha-dev`, Postgres 17, ports in Vikha's block: API 63221, Postgres 63222, Studio
http://127.0.0.1:63223, mail 63224; storage, edge functions and analytics off). Nothing goes to a cloud project. The
app and the backup connect to the port Postgres publishes on the Mac, `host.docker.internal:63222`, not through the
stack's Docker network, which `supabase start` re-creates (so they keep working across a stop and start), as the role
`vikha`: a login with no superuser, CREATEDB, CREATEROLE or BYPASSRLS, which owns our tables in `public`
and nothing else; Supabase's schemas (auth, storage, ...) stay Supabase's, and our tables get none of the grants
`anon` and `authenticated` get, so the Data API serves none of them. The schema is our migrations
(`supabase/migrations`, made by `supabase migration new`), applied by the app at start; the CLI's own apply and seed are off.
`supabase stop --workdir .` stops the stack and keeps the data. `supabase db reset --workdir apps/gantt` and
`supabase stop --no-backup --workdir apps/gantt` (from the repository's root) wipe it; `bash scripts/seed.sh` then starts the demo again. Development runs on the invented demo only; a team's own
data lives in its install (`deploy/README.md`). Older volumes from before the split (`supabase_db_vikha`, the plain
PostgreSQL 18 volume `vikha_gantt-db`) stay until the owner removes them.

`docker compose logs -f` shows what was pulled and every payment that could not be placed. Nothing has to stay open:
the containers read the chart's code from this checkout and pick up changes by themselves (the server restarts under
`node --watch`, the page rebuilds under esbuild's watch); `up -d --build` again only when a lock file changes.

What the app needs on this Mac (the folders of `.env`, the tracker's account, the database password, the backups) is
said where it is set: the header of `compose.yaml` and `.env.example`, which lists every key. `.env` is ignored by
git. A dump goes back with `bash scripts/restore.sh`.

## How it is built

Clean architecture on both sides; the layers are checked by `pnpm run quality` (dependency-cruiser, fallow). The
server and the page share the plan's types and the money rules through `packages/domain` (`@vikha/domain`); money
is integer minor units in code and a decimal only in the database and on the wire.
The layers and what each may import are rules (`.claude/rules/architecture/`), held by the gate (`Docs/Quality.md`);
how an error is handled, logged and reported is `.claude/rules/errors.md`. The look is the design system's and
nothing else, taken unchanged from its own repository (`.claude/rules/design/`). No map of the folders is kept here:
a folder's files, and each file's TSDoc, say what it holds.

## Tests

`pnpm --filter vikha-server test` (domain, use cases, adapters, the HTTP server; the database tests need
`TEST_DATABASE_URL` or the local Supabase's Postgres, and make a throwaway `gantt_test_*` database each) and
`pnpm --filter vikha-web test` (the page) at the root. The quality gates: `Docs/Quality.md`. Test data is invented; the repository holds no client
money, and `scripts/checks/tests/test_repository.py` fails if a payments file or money records get into git.
