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

# Product decision: tasks

- Sources are **connectors**: Jira first (read-only by default; «both ways» is a workspace setting), others later.
  A team may also keep its tasks in Vikha itself, or mix both, and leave a tracker step by step.
- **Each project says where its tasks are kept**, when it is made: in Vikha, or together with a tracker, which is read
  first; a change written back to it comes once tasks kept in Vikha work. A workspace is never asked for all (#729).
- **Each project kept in Vikha has a short key of its own**, chosen when it is made (`VH`), and its tasks are numbered by
  it (`VH-1`). The key is written in commits, so a task is found for good by every key it has or had (#816, #92).
- **Statuses and types** are one pool, the workspace's. A type stands on one of three levels (over tasks, a task, a
  sub-task) and goes through statuses of the pool. A **named set** says which types, and which statuses of each, a
  project works with; projects may share one, a project given none works by the whole pool, and none has a type or a
  status of its own. Labels stand beside the type and never replace it. A task moves from any status to any other
  until a workspace draws its workflow.
- **Priorities** are one list, the workspace's, each with when to choose it. A project picks those it works with and
  the one a new task gets, and may say in its own words when to choose each; their names and order stay the
  workspace's, so tasks of several projects compare (#808).
- **Spaces**: besides the shared project tasks, anyone adds their own space to the side menu. A space has members;
  nobody else sees it or anything in it, the workspace owner included: not in counts, search, history,
  notifications or exports. Links from a space to project tasks are seen only by its members. A space is handed
  over and handed back by hand. The PM's own tasks live in the PM's space.
- Recurring tasks repeat like Google Calendar; missed repeats do not pile up.
