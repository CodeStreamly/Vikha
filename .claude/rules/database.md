---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# Database

How the schema changes and how a query reaches PostgreSQL. Today it is the Postgres of a local Supabase stack
(`apps/gantt/supabase`, the Supabase CLI under OrbStack, VK-15): the app connects as its own role `vikha` (no
superuser; it owns the tables in `public`; `supabase/app-role.sh`), and Supabase's own schemas stay Supabase's. Next
it moves to Supabase in the cloud (`product.md`); everything here is written to carry over unchanged. The
development stack holds only the invented workspace: wiping it (`supabase db reset --workdir apps/gantt`, `supabase stop --no-backup --workdir apps/gantt`; the
folder is named, so no other project's stack on the machine is touched; run from the repository's root as the line's first command, before anything that could move the shell or change a link; no `.env*` there may set a `SUPABASE_*` value: a value of Vikha's own there, such as a provider's secret, takes a `VIKHA_` name and `supabase/config.jsonc` reads it with `env(VIKHA_...)`; the guard's refusal names the file and the value) is allowed, and `bash scripts/seed.sh` loads the data again.
Who may see which rows: `security.md`.

## Migrations

The schema is the SQL files in `apps/gantt/supabase/migrations/`, laid out as the Supabase CLI lays them out and
applied by the app at start, in order, each exactly once (`schema_migrations`,
`src/infrastructure/database/connection.ts`): a team's copy has no CLI. A version in `schema_migrations` that no file
holds stops the start before any SQL runs, naming it (`test/integration/migrationHistory.test.ts`), as Supabase's
own runner does. Queries go through Kysely, typed by
`schema.ts`.

- **The Supabase CLI makes the file, never a hand.** Before a schema change, read the CLI's own guide
  (`SUPABASE_TELEMETRY_DISABLED=1 supabase skill display migrations`), then
  `supabase migration new <snake_what_it_does> --workdir apps/gantt`: it writes the empty
  `<UTC YYYYMMDDHHmmss>_<name>.sql`, and the SQL is written into it. A file is never created or renamed by hand
  (`test/architecture/migrations.test.ts` refuses another shape, a moment that is no real one, two at one second).
  The SQL is written, not generated: the CLI's declarative schema (pg-delta) is still alpha.
- **A migration that has been committed is never edited.** Every change is a new file. The only exception is a
  comment fix before anyone has run it.
- **The file's header** says what it does, which tables it touches and anything destructive; SQL in lower case.
- **Context7 first, every time.** A migration and its rollback are written only after Context7 was asked how to do
  them right for the Supabase and PostgreSQL versions in use (locks, transactions, the rows already there, the way
  back). `scripts/checks/migration_docs_guard.py` holds it: a write under `supabase/migrations/` or
  `supabase/rollbacks/`, or a `supabase migration ...` / `supabase db diff|push`, is refused until this agent asked
  Context7 about migrations or rollbacks within the hour; it gives no facts of its own, since they go stale.
- **Every migration has its rollback**: `apps/gantt/supabase/rollbacks/<the same file name>`, written with the Write
  tool (the CLI makes no rollback), its header saying what it undoes and what is lost. It is the SQL a later forward
  migration would carry to undo it, never run by the app; an update's way back is the dump (`deploy/upgrade.sh`). A
  rollback that would lose a row or change what a row means stops with an exception naming it instead; a migration
  that changed only rows says the dump holds them. `test/architecture/rollbacks.test.ts` pairs the two folders;
  `test/integration/rollbacks.test.ts` runs every migration, its rollback and the migration again on a throwaway
  database and compares the schema from `pg_catalog` (columns, constraints, indexes, policies, functions, types, row
  level security, every privilege, default ones included) after each; `test/integration/rollbackData.test.ts` shows
  rows surviving and a refusal.
- **A migration still being written** may change after the running app applied it, and the development database
  keeps the old shape. `.venv/bin/python scripts/checks/dev_migration_undo.py <version>` runs its rollback and takes
  it out of `schema_migrations` in one transaction, as the app's role. It works only on the development stack, where
  `apps/gantt/.env` is the seeded one. The app applies the migration again at its next start (a change to a server
  file restarts it).
- **Read the PostgreSQL documentation for every construct** you use (and, once we are on it, Supabase's), not a
  sibling migration or memory. The file's header says why the change exists.
- **The owner's data is live.** A migration is safe for the rows already there: a new `NOT NULL` column has a
  default or a backfill in the same file; a rename keeps the data; nothing is dropped while code still reads it.
- **Nothing is deleted without a way back** (`workflow.md` §Never). A destructive step (drop, rename, a backfill
  that overwrites) first copies what it removes, and the task records how to restore it. Before such a migration
  runs on the owner's data, a dump is taken (`backup`). No command wipes a database but the local development
  one (enforced by `scripts/checks/database_guard.py`).
- `test/integration/database.test.ts` applies every migration to a throwaway database on the local Supabase's
  Postgres (`scripts/quality.sh` finds it); a new migration adds
  the test that proves its data survives.

## Production is read-only for agents

An agent never changes a database by hand unless it is the local development one (`supabase start` in `apps/gantt`:
127.0.0.1, port 63222). That covers a write, a migration, a schema change and a delete, sent from the shell (`psql`,
`pg_restore`, `supabase db push` / `migration up` with `--remote`, `--linked` or `--db-url`) or through a Supabase
MCP tool (`execute_sql` with a write, `apply_migration`, branch merges and resets). It holds even with the owner's
yes. Any other host, and a target the agent cannot name (a `$VARIABLE`, no host at all), counts as production.
Reads pass: `SELECT`, `\d`, `list_tables`, logs, advisors.

Production data changes only through a script or a use case committed in the repository, with a `--dry-run` that
runs first and is read, then run as written. Enforced by `scripts/checks/database_guard.py` (Bash and the
`mcp__.*[Ss]upabase.*` tools, level deny, no ask). It reads through wrappers (`bash -c`, `eval`, `timeout`,
`sudo`, `xargs`) and counts a local session that moves on (`\c`, `\!`) as production; it matches text, so its known
gaps are listed in `scripts/checks/database_production.py`.

## Naming

- `snake_case`, lowercase SQL keywords in new files, no reserved words.
- Tables are plural (`payments`, `receipts`); columns are singular; a foreign key is the singular table plus `_id`.
- Every new table has `COMMENT ON TABLE` saying what one row is.

## Table shape

- Primary key: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()` for new tables (Supabase keys users by `uuid`).
  Existing text keys stay until a task moves them.
- Mutable tables carry `created_at timestamptz NOT NULL DEFAULT now()` and `updated_at timestamptz`. A table whose
  rows people change also keeps who and why, the way `payment_log` does.
- **Every table that holds a workspace's data has `workspace_id`**, not null, so access can be enforced per
  workspace (`security.md`). Tables created before workspaces get it in the task that brings workspaces (VK-8).
- Money is `numeric(14, 2)` with the currency beside it; durations are minutes or hours named in the column.
- History is kept: a row people relied on is never rewritten in place by a later edit elsewhere; `ON DELETE
CASCADE` only for rows that are part of their parent (invoices of a payment), never across owners.

## Queries

- **No query in a loop.** Read a set with one query (`= ANY(%s)`, a join), write with one `executemany` or one
  statement.
- Select the columns the caller needs; a list that can grow is paginated.
- Parameters are always bound (`%s`), never formatted into the SQL string.
- Every write that belongs to a workspace carries the workspace in its `WHERE`, even once row-level security is on:
  the filter is defence in depth.
