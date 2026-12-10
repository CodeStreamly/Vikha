---
paths:
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/web/src/infrastructure/**'
  - 'packages/domain/src/**'
  - 'Docs/Tasks/**'
---

# Calling an API: read the contract, never recall it

Vikha calls Jira and Confluence (Atlassian), Google Calendar and the NBU exchange rates, and the page calls our own
server. **A contract you call is read from its source before you design against it.** An invented field, parameter
or limit does not fail loudly: the code encodes it, and it arrives later as a bug.

## Where the source is

| Calling        | Read, in this order                                                                                                                                                                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a third party  | 1. its official reference for the version we call (Atlassian REST v3, Google Calendar v3, the NBU open data API), linked from the adapter's docstring; 2. a recorded real response in `server/test/fixtures/`, which is what we actually integrated against; 3. the client library's own type stubs, if we use one |
| our own server | the handler in `interface/` and the use case behind it; the page's `infrastructure/` narrows the answer from `unknown`                                                                                                                                                                                             |
| our database   | the migrations (`database.md`)                                                                                                                                                                                                                                                                                     |

- **A sibling adapter is not a source.** Copy its shape (port, adapter, validation, tests), never its endpoints,
  fields, paging or limits.
- **No source to cite means it is a guess.** Write it down in the task as an open point with the call that would
  settle it; do not code it.

## What to settle before writing the call

1. **What the endpoint can and cannot return.** A list that omits a field means one more call per item: a cost, not
   a detail.
2. **Paging and limits.** How a page is asked for, the most per page, the rate limit and what a 429 looks like; Jira's
   issue search pages by `nextPageToken`, its other lists (worklogs) by `startAt`.
3. **Identity.** Which id is stable (Jira's numeric id, not the key, which changes on a move; an account id, not a
   name or an email).
4. **Failure.** Every status it can answer, the error body, and what "did nothing" looks like, so an error is never
   read as data.

## Then

- Call it once with real credentials, and record the response, with names and numbers replaced by invented ones,
  in `tests/fixtures/` as the contract the adapter's tests run against.
- The adapter validates every answer with a `TypeAdapter` and turns it into our own types at once; nothing raw
  leaves `infrastructure/`.
- Every call has a timeout; a failure reaches the page as a reason the person can read (the chart serves the cache
  and says why).
- Writing to Jira is allowed only as `workflow.md` §Never says.
