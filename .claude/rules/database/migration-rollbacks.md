---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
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
- **A migration still being written** may change after the running app applied it, and the development database
  keeps the old shape. `.venv/bin/python scripts/checks/dev_migration_undo.py <version>` runs its rollback and takes
  it out of `schema_migrations` in one transaction, as the app's role. It works only on the development stack, where
  `apps/gantt/.env` is the seeded one. The app applies the migration again at its next start (a change to a server
  file restarts it).
