---
id: VK-11
created: 2026-12-08
needs: [VK-4, VK-2]
milestone: Tasks
design: canvas-2026-12-08-jira-two-way
---

# Jira status moves both ways, when allowed

**What.** The workspace setting «Jira: read-only / both ways» (default read-only); under both ways a board move becomes a Jira transition (`onJiraStatus`), a refusal returns Jira's message.

**Done when.** With the setting on, a Jira card moved on the board changes its status in Jira; with it off nothing writes to Jira.
