---
title: 'What happens to the tasks of a status, a type or a priority that is removed?'
description: 'The tasks that have it are shown first, each gets another one you choose, and their history keeps the old name.'
---

Nothing is removed while you have not said what its tasks get instead. Vikha shows you those tasks, moves them and
removes the entry in one step, or does neither.

- **Which tasks.** Each with its key, title, project and who does it, and how many there are. A long list is narrowed by
  project or by words.
- **One answer for all.** The nearest entry stands ready; another one you pick goes to every task shown. With the list
  narrowed it goes to those shown alone.
- **An answer of its own.** Any task may get another one than the rest. Before you save, Vikha says how many get what.
- **What its project has.** Each task is offered only what its project works with. Where the project does not have the
  answer for all, the nearest it has is chosen and marked. A removed priority's place in a project's choice is taken by
  the answer for all.
- **A type and its statuses.** A task whose new type does not have its status gets the nearest by meaning, and you may
  pick another. A type that went through a removed status goes through the one its tasks get.
- **Somebody was faster.** When a task got the entry or lost it meanwhile, nothing is removed: you see the list as it is
  now, with the answers you gave.
- **What stays.** Each task's history keeps the old name. The last entry a task could not do without is not removed, and
  the form says why.
- **Jira.** Its tasks are shown apart. Nothing changes in Jira; Vikha says what they are read as from then on.
- **Who may.** Whoever may change the settings and sees every project; for a priority a project works with no more,
  whoever may change that project's priorities.
- **With an agent.** `read_tasks_having` shows the tasks; `remove_status`, `remove_type` and `remove_priority` take one
  answer for all and others for some.

Where the truth is: [the tasks that have it](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/tasksHaving.ts),
[the answers](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/answeredTasks.ts).
