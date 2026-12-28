---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/**'
---

# Every migration has its rollback

- **Every migration has its rollback**: `apps/gantt/supabase/rollbacks/<the same file name>`, written with the Write
  tool (the CLI makes no rollback), its header saying what it undoes and what is lost. It is the SQL a later forward
  migration would carry to undo it, never run by the app; an update's way back is the dump (`deploy/upgrade.sh`). A
  rollback that would lose a row or change what a row means stops with an exception naming it instead; a migration
  that changed only rows says the dump holds them. `test/architecture/rollbacks.test.ts` pairs the two folders;
  `test/integration/rollbacks.test.ts` runs every migration, its rollback and the migration again on a throwaway
  database and compares the schema from `pg_catalog` (columns, constraints, indexes, policies, functions, types, row
  level security, every privilege, default ones included) after each; `test/integration/rollbackData.test.ts` shows
  rows surviving and a refusal.
- **A test of a rollback** goes through the stores only while every migration is in, since a store reads and writes
  today's columns: it writes before the newer migrations are undone (`newerThan`, `rollBack`) and runs them again,
  oldest first (`runFile`), before it reads. `rollBack` leaves `schema_migrations` as it was, so `migrate` runs
  nothing again.
- **A migration still being written** may change after the running app applied it (the empty file the CLI makes is
  applied too, at the next change of a server file), and the development database keeps the old shape. `.venv/bin/python scripts/checks/dev_migration_undo.py <version>` runs its rollback and takes
  it out of `schema_migrations` in one transaction, as the app's role. It works only on the development stack, where
  `apps/gantt/.env` is development's. The app applies the migration again at its next start (a change to a server
  file restarts it).
