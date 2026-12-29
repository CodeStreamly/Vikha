---
title: 'How do I find a task by its priority or label?'
description: 'Marking a task kept in Vikha with what comes first and what belongs together, and finding it on the board by either.'
---

You say once, on the task, that it comes first or that it belongs with others, and everybody who sees the task finds it
on the board by that.

- **Priority.** High, normal or low, chosen in the task's form. A task nobody chose one for is normal. On the board the
  card of a high one has a flag, of a low one an arrow down, of a normal one no mark.
- **Labels.** Words of your own, as many as the task needs, each up to 40 characters, shown in the task's window and not
  on its card. As you type, Vikha offers those on the tasks you see; any other word becomes a new label.
- **One set for the company.** The same word is one label in every project, whatever its capitals and spaces: type
  «client feedback» while «Client feedback» stands on a task you see, and yours gets «Client feedback».
- **Which tasks.** A story, a task, a bug and the company's own types of that level, kept in Vikha. A milestone and a
  sub-task have neither, and those a task has in Jira are not shown.
- **Only some tasks.** «Filters» on «Project tasks» has «Priority» and, once a task has a label, «Label». Of several
  labels one is enough; a priority and a label must both fit. The page's link keeps the choice. A label in a task's
  window opens the board with its tasks. A task changed so that it no longer fits leaves the board, and a note offers
  «Put back».
- **By priority.** «Lanes» puts the cards in lanes by priority. A card carried to another lane, or given a priority in
  its menu, changes it at once. Jira's tasks stand under «No priority».
- **What changed.** The task's history says which priority became which, which labels were added and which taken off, by
  whom and when.
- **Who may.** Whoever may change tasks: from the start the owner, project managers, product owners
  and the team. Others only read both.
- **With an agent.** `read_plan` and `read_task` give both; `create_task` and `change_task` set them under your rights.
  The labels an agent sends take the place of all the task had.

## Not yet

- Priorities of the company's own, each with when to choose it (#808)
- The priority and the labels a task has in Jira (#412)

Where the truth is: [the labels](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/taskLabels.ts),
[who has which](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/taskMarks.ts).
