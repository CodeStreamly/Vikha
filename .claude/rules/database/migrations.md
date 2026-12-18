---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# A migration is made by the CLI, never edited, and has its rollback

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
- **Nothing is deleted without a way back** (`workflow/never.md`). A destructive step (drop, rename, a backfill
  that overwrites) first copies what it removes, and the task records how to restore it. Before such a migration
  runs on the owner's data, a dump is taken (`backup`). No command wipes a database but the local development
  one (enforced by `scripts/checks/database_guard.py`).
- `test/integration/database.test.ts` applies every migration to a throwaway database on the local Supabase's
  Postgres (`scripts/quality.sh` finds it); a new migration adds
  the test that proves its data survives.
