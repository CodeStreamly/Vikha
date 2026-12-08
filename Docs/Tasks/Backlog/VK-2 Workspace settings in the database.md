---
id: VK-2
created: 2026-12-08
needs: [VK-1]
milestone: Workspace and access
design: ask-2026-12-08-workspaces-access (stage A, server side)
---

# Workspace settings in the database

**What.** Move a company's settings out of `.env` into its workspace in the database: Atlassian site, Jira project, the project and start-date fields, the status mapping, the team, the time off calendar, the priorities page. Tokens encrypted with a key generated on first start. `.env` keeps only the database, the key, the port and the hosts; a value set there still wins.

**Done when.** The first workspace runs from database settings with today's values moved over without retyping; the page shows the same plan as before.
