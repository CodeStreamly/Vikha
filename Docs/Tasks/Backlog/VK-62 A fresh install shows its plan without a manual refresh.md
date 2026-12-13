---
id: VK-62
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# A fresh install shows its plan without a manual refresh

**Why.** Seen on 13 Dec 2026 in Chrome on a team's install (127.0.0.1:63300) right after its database was restored
from a dump: Portfolio and Payments showed only skeleton rows. Pressing «Refresh» pulled Jira
(`POST /api/refresh` 200, «Jira pulled: 956 items»), and the page still showed skeleton rows until it was reloaded.
`/health` answered `jiraAsOf: ""`: the install had never pulled Jira, and nothing pulled it by itself.

**What.**

1. An install with no Jira copy yet pulls Jira on its own when it starts (or on the first page load), and the page
   says it is pulling instead of showing skeleton rows with no end.
2. After a refresh the page shows the new plan without a reload.
3. A failed first pull shows its reason, as a later failed refresh already does.

**Done when.** A fresh install (empty Jira cache, a Jira site set) opened in a browser shows the plan without anyone
pressing «Refresh» or reloading; after «Refresh» the page shows the new data at once; the page's tests cover both.
