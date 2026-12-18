---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Every outside service is a connector behind a port the core names in its own words

Every outside service (a task tracker, a transcript source, an AI model or client, a calendar, a rates feed, an
error tracker, any service added later) is an adapter in `infrastructure/<service>/` behind a port in
`application/ports.ts` named by what it provides (`TaskSource`, `TranscriptSource`, `Assistant`, `ErrorReporter`),
never by the service. The adapter turns the service's answer into Vikha's types at once; nothing of the service's
shape (its fields, statuses, ids, paging) passes the port. A new service is a new adapter beside the others, chosen in
the workspace's settings. `domain/` and `application/` name no service: the stage `vendor-names` refuses the error
trackers' names (Sentry, Datadog...) outside `infrastructure/telemetry/`; `vikha/layer-names` refuses an
infrastructure word there and any service's name (Jira, Atlassian, Confluence, Google, NBU, ClickUp, Fireflies, Claude,
OpenAI...) as a word of a declared name, a member or a parameter, in both apps and `packages/domain`.
