---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'ee/**'
  - 'deploy/**'
  - 'Docs/**'
  - 'README.md'
---

# Product decision: the agent

- Agents work through an **MCP server over the same use cases** as the page (same rules, rights and history), never
  straight in the database. An agent has its own identity and rights; history says «Agent on behalf of <person>».
- **A person lets an AI client into the workspaces they choose**, one, several or all, with rights for each. The agent
  names the workspace it means and every answer names it too; with several and none named nothing is done. A workspace
  made or joined later is not opened by itself (#770).
- Time tracking from the agent's work: `plugins/vikha-time` (#15).
- The same MCP server is offered as a Claude connector, a ChatGPT plugin and through a Claude Code plugin.
