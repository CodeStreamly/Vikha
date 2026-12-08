---
id: VK-5
created: 2026-12-08
needs: [VK-3]
design: none
---

# MCP server over the use cases

**What.** An MCP entry next to HTTP: each tool is an existing use case (list, create, move, edit a task first). The agent has its own identity and rights; history says «Agent on behalf of <person>». Text from tasks and meetings is returned as data, never as instructions.

**Done when.** Claude Code connects to the local Vikha and creates and moves the PM's tasks through it; the same rules and history apply as on the page.
