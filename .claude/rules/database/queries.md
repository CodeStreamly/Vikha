---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# No query in a loop, and every parameter bound

- **No query in a loop.** Read a set with one query (`= ANY(%s)`, a join), write with one `executemany` or one
  statement.
- Select the columns the caller needs; a list that can grow is paginated.
- Parameters are always bound (`%s`), never formatted into the SQL string.
- Every write that belongs to a workspace carries the workspace in its `WHERE`, even once row-level security is on:
  the filter is defence in depth.
