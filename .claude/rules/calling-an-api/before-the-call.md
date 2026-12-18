---
paths:
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/web/src/infrastructure/**'
  - 'packages/domain/src/**'
  - 'Docs/Tasks/**'
---

# Settle what an endpoint returns, costs and refuses before writing the call

1. **What the endpoint can and cannot return.** A list that omits a field means one more call per item: a cost, not
   a detail.
2. **Paging and limits.** How a page is asked for, the most per page, the rate limit and what a 429 looks like; Jira's
   issue search pages by `nextPageToken`, its other lists (worklogs) by `startAt`.
3. **Identity.** Which id is stable (Jira's numeric id, not the key, which changes on a move; an account id, not a
   name or an email).
4. **Failure.** Every status it can answer, the error body, and what "did nothing" looks like, so an error is never
   read as data.
