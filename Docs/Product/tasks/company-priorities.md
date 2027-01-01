---
title: 'How does a company set its own priorities?'
description: 'The list of priorities a company keeps, what a new task gets, when to choose each, and the ones a project works with.'
---

A company that changed nothing has three: High, Normal and Low. It can have its own instead, and each project works with
those it needs.

- **The company's list.** «Priorities» under «Tasks» in the workspace's settings, the most important first. You add one,
  rename it, give it a colour and say when to choose it. Arrows move it one place up or down; each change is saved at once.
- **When to choose it.** Up to 200 characters, which stand under the name wherever a priority is chosen. A name has up to
  40, and no two are the same.
- **What a new task gets.** One of them has «A new task gets it». Turned on at another, it moves there. The tasks nobody
  chose a priority for keep the one they were shown with.
- **What a project works with.** «Choose priorities» in the project's window: tick those it needs, say which one its new
  tasks get, and write its own words of when to choose each. Names, colours and the order are the company's. Until a
  project chooses, it works with all of them.
- **One that goes.** From the company's list or from a project, its tasks get another one:
  [What happens to the tasks of a status, a type or a priority that is removed?](removing.md)
- **Another project.** A task that comes to a project without its priority gets the nearest the project works with.
- **Jira.** A project in Jira keeps the priorities it has there and chooses none here.
- **Who may.** The company's list: whoever may change its settings and sees every project; the others who see the settings
  read it. A project's: whoever may change its plan, everybody's tasks and its issues.
- **With an agent.** `add_priority`, `change_priority`, `order_priorities`, `remove_priority` and `choose_priorities` do
  the same under your rights. `read_statuses_and_types` gives the priorities of each project and when to choose each.

Where the truth is: [the company's list](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/changingPriorities.ts),
[what a project chooses](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/givingPriorities.ts).
