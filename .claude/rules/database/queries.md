---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# No query in a loop, and every value bound

- **No query in a loop.** Read a set with one query (its ids in one `where`, a join), write a list with one statement,
  in portions when it can grow (`insertRows`; `server/test/architecture/rowsInPortions.test.ts` fails one without).
  Every store method that reads or writes a list has a test showing one row and twenty take the same number of queries
  (`queriesOf` in `server/test/integration/databases.ts`); `server/test/architecture/queryCounts.test.ts` fails a new
  one without it.
- **A transaction holds up nobody it need not**: a turn of one workspace is an advisory lock on it, never a whole table,
  and inside one nothing is asked over the pool (`server/test/architecture/transactions.test.ts`).
- Select the columns the caller needs; a list that can grow is paginated.
- Every value is bound: Kysely's builder and its `sql` template send each as a parameter. `sql.raw` and `sql.lit`
  write their text into the statement, so no value from outside goes through them.
- Every write that belongs to a workspace carries the workspace in its `WHERE`, even once row-level security is on:
  the filter is defence in depth.
