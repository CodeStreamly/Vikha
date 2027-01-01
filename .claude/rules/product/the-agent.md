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
- **An action is described once** and is there at the same time for the agent inside Vikha, over MCP and in a terminal,
  for a developer or an administrator who works there. It is built for a thousand of them: an agent is shown the main
  ones and finds the rest.
- **Whatever a person does on the page, their agent does too** (#815): a save of the page and the agent's action for it
  come in the same change. The everyday work is done by the agent through these actions; the page is where a person
  looks, and it is still tested in full. Only what is a person's alone stays on the page: signing in, letting a client
  in, a key or a password, deleting a workspace; the agent says where that is done.
- **A person lets an AI client into the workspaces they choose**, one, several or all, with rights for each. The agent
  names the workspace it means and every answer names it too; with several and none named nothing is done. A workspace
  made or joined later is not opened by itself (#770).
- **Each person connects their own agent**, as in Slack: their Claude, ChatGPT or another, through the account they have
  in that company, and it may do no more than they may. Everybody but a client of the company finds the address, sees
  their own agents and ends them, with no right to the settings; who edits the settings sees and ends everybody's.
- **What a person's agent records is saved at once**, except money, pay, rights and removals: those wait for that
  person's yes in Vikha (VH-472, `product/vikha-does-it-itself.md`).
- **On a task an agent does stand both**, the agent and the person who answers for it; a project may set the agent alone
  (`product/a-project-sets-its-own.md`). Such a doer is no user, is not invited and is not counted as one; a person who is
  not found yet stands on a task the same way (VH-911, VH-927).
- Time tracking from the agent's work: `plugins/vikha-time` (#15).
- The same MCP server is offered as a Claude connector, a ChatGPT plugin and through a Claude Code plugin.
