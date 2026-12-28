---
title: "What are a task's key and link?"
description: 'The letters and the number a task of Vikha is called by, how they change, and the address it opens at.'
---

A task kept in Vikha has a short name of its own, such as `HS-12`, and an address that opens it. You can write either
one anywhere, and it goes on working when the task moves.

- **Its key.** The project's code and a number, never given twice: `HS-1`, `HS-2`. A project made with no code gets one
  from its name: «Harbor site» gives `HS`.
- **Its link.** The key after your workspace's address: `https://acme.vikha.local/HS-12`.
- **Choosing the code.** 2 to 10 Latin letters and digits, a letter first. One that another project has, or whose tasks
  had it, is refused.
- **Another code.** It can be changed and not taken away. The project's tasks are then numbered by it, each with its own
  number where that one is free.
- **Another project.** A task moved there takes the next number of that project.
- **Former keys.** A task still opens by every key it had.
- **An older project.** One with no code from before calls its tasks by the letters of the company, until you give it a
  code.
- **Who may.** The code is changed by whoever may change the plan or the workspace's settings.
- **With an agent.** `read_task` finds a task by any key it had, `create_project` and `change_project` take the code.

The tasks of a project in Jira keep the keys Jira gave them.

## Not yet

- Copying the link from the task, with its project and milestone above the title (#818)

Where the truth is:
[the project's key](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/projectKeys.ts),
[the numbers](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/taskNumbers.ts).
