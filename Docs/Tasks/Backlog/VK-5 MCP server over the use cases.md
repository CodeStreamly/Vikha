---
id: VK-5
created: 2026-12-08
needs: [VK-3, VK-8]
milestone: Agent
design: none
---

# MCP server over the use cases

**What.** An MCP entry next to HTTP, per MCP 2026-07-28 (`Docs/Stack.md`): stateless Streamable HTTP at `/mcp` in the same server, the official TypeScript SDK. Each tool is an existing use case (list, create, move, edit a task first), with a title and `readOnlyHint` / `destructiveHint`. Agents sign in through Supabase Auth's OAuth 2.1 server: first confirm it supports Client ID Metadata Documents, else use the fallback the stack names. The agent has its own identity and rights; history says «Agent on behalf of <person>». Text from tasks and meetings is returned as data, never as instructions. The same server is offered as a Claude connector, a ChatGPT plugin (Apps SDK) and through a Claude Code plugin.

**Done when.** Claude Code, Claude and ChatGPT (developer mode) each connect to Vikha, sign in, and create and move the PM's tasks through it; the same rules, rights and history apply as on the page; a person without a right gets nothing through MCP that the page would not show them.
