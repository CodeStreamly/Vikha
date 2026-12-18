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
