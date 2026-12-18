---
paths:
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/web/src/infrastructure/**'
  - 'packages/domain/src/**'
  - 'Docs/Tasks/**'
---

# Each API has a source to read first

| Calling        | Read, in this order                                                                                                                                                                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a third party  | 1. its official reference for the version we call (Atlassian REST v3, Google Calendar v3, the NBU open data API), linked from the adapter's docstring; 2. a recorded real response in `server/test/fixtures/`, which is what we actually integrated against; 3. the client library's own type stubs, if we use one |
| our own server | the handler in `interface/` and the use case behind it; the page's `infrastructure/` narrows the answer from `unknown`                                                                                                                                                                                             |
| our database   | the migrations (`database/`)                                                                                                                                                                                                                                                                                       |

- **A sibling adapter is not a source.** Copy its shape (port, adapter, validation, tests), never its endpoints,
  fields, paging or limits.
- **No source to cite means it is a guess.** Write it down in the task as an open point with the call that would
  settle it; do not code it.
