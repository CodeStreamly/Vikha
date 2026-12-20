---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# No query in a loop, and every parameter bound

- **No query in a loop.** Read a set with one query (`= ANY(%s)`, a join), write with one `executemany` or one
  statement. Every store method that reads or writes a list has a test showing one row and twenty take the same
  number of queries (`queriesOf` in `server/test/integration/databases.ts`); `server/test/architecture/queryCounts.test.ts`
  fails a new one without it.
- Select the columns the caller needs; a list that can grow is paginated.
- Parameters are always bound (`%s`), never formatted into the SQL string.
- Every write that belongs to a workspace carries the workspace in its `WHERE`, even once row-level security is on:
  the filter is defence in depth.
