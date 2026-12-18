---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# Every table has a uuid key, timestamps and its workspace

- Primary key: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()` for new tables (Supabase keys users by `uuid`).
  Existing text keys stay until a task moves them.
- Mutable tables carry `created_at timestamptz NOT NULL DEFAULT now()` and `updated_at timestamptz`. A table whose
  rows people change also keeps who and why, the way `payment_log` does.
- **Every table that holds a workspace's data has `workspace_id`**, not null, so access can be enforced per
  workspace (`security/`). Tables created before workspaces get it in the task that brings workspaces (VK-8).
- Money is `numeric(14, 2)` with the currency beside it; durations are minutes or hours named in the column.
- History is kept: a row people relied on is never rewritten in place by a later edit elsewhere; `ON DELETE
CASCADE` only for rows that are part of their parent (invoices of a payment), never across owners.
