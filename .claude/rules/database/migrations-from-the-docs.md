---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# A migration and its rollback are written from the docs, never from a sibling or memory

- **Context7 first, every time.** A migration and its rollback are written only after Context7 was asked how to do
  them right for the Supabase and PostgreSQL versions in use (locks, transactions, the rows already there, the way
  back). `scripts/checks/migration_docs_guard.py` holds it: a write under `supabase/migrations/` or
  `supabase/rollbacks/`, or a `supabase migration ...` / `supabase db diff|push`, is refused until this agent asked
  Context7 about migrations or rollbacks within the hour; it gives no facts of its own, since they go stale.
- **Read the PostgreSQL documentation for every construct** you use (and, once we are on it, Supabase's), not a
  sibling migration or memory. The file's header says why the change exists.
