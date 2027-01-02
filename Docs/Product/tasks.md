---
title: 'Tasks and the tracker'
description: 'Where the tasks come from: kept in Vikha itself, or read from Jira, how often, and what can be done with them here.'
---

A project made in Vikha keeps its tasks here. The tasks of a project in Jira are read from there, and Vikha changes
nothing in Jira.

- **Tasks in Vikha.** They are made, changed, discussed and cancelled on the page or by your AI agent, each
  change with its history.
- **Connecting Jira.** The workspace's settings ask for the site, the account and its token, test them, and let you
  choose the projects. A project of Jira can also be picked later, as you [make one](projects.md).
- **Reading again.** Vikha reads the tasks every fifteen minutes, and at once when you press «Refresh». When that fails,
  the last plan stays on the page with a notice; when only some of the projects were read, it says so.
- **The board.** «Project tasks» shows the team's tasks by status, in lanes by project, person, priority or due day.
  Those kept in Vikha are made and moved there; Jira's are there to read.
- **My tasks.** What is assigned to you, by its day.
- **A task.** Its project, milestone, owner and days, its hours against the estimate, and the history of its dates.
- **Statuses, types and priorities of your own.** The company names the steps of its work, the kinds of tasks and what
  comes first, and says what each step means. One that has tasks is removed only after you say what each of them gets.
- **Time.** Hours written in Jira count in the plan and in each person's load.

More: [How do I make and change a task in Vikha?](tasks/in-vikha.md),
[When did the work on a task begin and close?](tasks/true-days.md),
[What are a task's key and link?](tasks/key-and-link.md),
[How do I link two tasks, and what does a link do?](tasks/links.md),
[How do I find a task by its priority or label?](tasks/priority-and-labels.md),
[How does my AI agent find a task?](tasks/found-by-an-agent.md),
[How does a company set its own priorities?](tasks/company-priorities.md) and
[What happens to the tasks of a status, a type or a priority that is removed?](tasks/removing.md)

## Not built yet

- Tasks of your own (#6), and a task that waits blocked and freed by Vikha itself (VH-834)
- Moving a Jira task on the board (#14), and writing time in Vikha (#29)
- Jira's own statuses and types matched to the company's (#241)
- Connecting Jira with fewer questions, and saying what could not be read (#410)
- «My tasks» with every open task: it leaves out one with no project (#443)
- Fields of the company's own (#503), and a type that is not work (#445)
- Moving a project from Jira into Vikha with its history (#30)
