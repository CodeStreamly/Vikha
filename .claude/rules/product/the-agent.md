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
- Time tracking from the agent's work: `plugins/vikha-time` (VK-12).
- The same MCP server is offered as a Claude connector, a ChatGPT plugin and through a Claude Code plugin.
