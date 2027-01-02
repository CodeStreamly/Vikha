---
title: 'How do I make and change a task in Vikha?'
description: 'Tasks of a project kept in Vikha: making one, changing it, talking about it, cancelling it, and who may.'
---

A project made in Vikha keeps its tasks here, on three levels: a milestone, the tasks under it, and their sub-tasks. A
task may also stand under no milestone.

- **Making one.** «New task» on the chart, or «Add a milestone or a task» in the project's window. Only its title
  is required; everything else can be said later.
- **Changing it.** Its person, days, estimate, status, milestone and words. Each change stays in the task's history:
  what it was, what it is, who changed it, when and why.
- **Two people at once.** If a colleague changed the same field first, Vikha says so and leaves what you entered in the
  form; close it to see the task as it is now. Changes of two different fields are both kept.
- **Links, priority and labels.** What [waits for what](links.md), what comes first and
  [what belongs together](priority-and-labels.md).
- **On the board.** «New task» makes one in the project shown or asks which. «Add» under a column takes a title and makes
  the task there, in the project of its lane; in other lanes it is there only while one project kept in Vikha is shown. A
  card is carried to any column its type goes through.
- **The estimate.** Once the work starts, the estimate stays as it was, and you change only what is left.
- **The true days.** When the work began and closed is counted, and can be said:
  [When did the work on a task begin and close?](true-days.md)
- **Talking about it.** Comments and answers to them. Nobody changes them later.
- **Cancelling it.** A cancelled task stays with its history and can be opened again. Nothing is deleted.
- **Its key and its link.** `VH-12`, and the address it opens at: [What are a task's key and link?](key-and-link.md)
- **Who may.** Whoever may change the plan makes and changes a milestone; whoever may change tasks, any other task.
- **With an agent.** `create_task`, `change_task` and `comment_task` do the same under your rights; each change and
  comment says that an agent made it for you. The agent is given back the task whole or, when it asks for a short
  answer, which task it is and what changed of what you may see, Vikha's own changes marked, or which comment it made
  and in which thread. `read_task` gives a task whole or in parts, `find_tasks` [finds one](found-by-an-agent.md).

## Not yet

- Tasks of your own that belong to no project (#6)
- Fields of the company's own (#503)
- Which status may follow which: today any may follow any (#774)
- Moving a project from Jira into Vikha with its history (#30)

Where the truth is: [making and changing](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/savingTasks.ts),
[who may](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/taskRights.ts).
