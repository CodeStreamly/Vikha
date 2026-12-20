---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# A migration keeps every row the owner already has

- **The owner's data is live.** A migration is safe for the rows already there: a new `NOT NULL` column has a
  default or a backfill in the same file; a rename keeps the data; nothing is dropped while code still reads it.
- **Nothing is deleted without a way back** (`workflow/never.md`). A destructive step (drop, rename, a backfill
  that overwrites) first copies what it removes, and the task records how to restore it. Before such a migration
  runs on the owner's data, a dump is taken (`backup`). No command wipes a database but the local development
  one (enforced by `scripts/checks/database_guard.py`).
- `test/integration/database.test.ts` applies every migration to a throwaway database on the local Supabase's
  Postgres (`scripts/quality.sh` finds it); a new migration adds
  the test that proves its data survives.
