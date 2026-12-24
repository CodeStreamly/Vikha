---
paths:
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/web/src/infrastructure/**'
  - 'packages/domain/src/**'
  - 'Docs/Tasks/**'
---

# An API answer is recorded once, validated always and never leaves infrastructure raw

- Call it once with real credentials, and record the response, with names and numbers replaced by invented ones, in
  `server/test/fixtures/` as the contract the adapter's tests run against.
- The adapter validates every answer with zod (`infrastructure/parse.ts`) and turns it into our own types at once;
  nothing raw leaves `infrastructure/`.
- Every call has a timeout; a failure reaches the page as a reason the person can read (the chart serves the cache
  and says why).
- Writing to Jira is allowed only as `workflow/never.md` says.
