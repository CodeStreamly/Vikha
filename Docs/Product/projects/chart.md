---
title: 'How do I read the chart?'
description: 'What a bar, a diamond, a colour, the zoom and a filter mean, and what the portfolio says of each project.'
---

You see what has to be done, in what order and by which day, and which milestone needs you. «Portfolio» gives each
project one row. «Gantt chart» opens on the first project by priority with its milestones alone; the arrow in a row
opens the tasks under it. A click opens what you see, and nothing is dragged.

- **A bar** is a task from its start to its due day: grey to do or cancelled, blue in progress, amber blocked, green
  done. Its darker part is the hours spent of the estimate: a sub-task's own, a task's added up from its sub-tasks. A
  thin dark bar is a milestone's own.
- **A pale bar with a dashed edge** lacks a day of its own and stands on the days of its parent or its milestone. Red
  stripes are the days after its milestone, or a sub-task's task, has ended.
- **«No milestone»** is the row of the work that stands under none.
- **A diamond** is a milestone on its due day. Red with «!» is [late or at risk](milestone-date.md).
- **A violet outline** is a milestone's critical path: the tasks that wait for the end of one another, up to the one finishing last.
- **An arrow** goes to the task that [waits for the end](../tasks/links.md) of this one. Red and dashed, it starts sooner.
- **A coin** is a [payment](../money/expected.md). A dotted line ties it to its milestone, or an advance to the day the
  work starts. One of no milestone stands alone, in the portfolio only. The key under the chart names its signs.
- **Zoom**, from «Day» to «Quarter», changes the scale alone. While you compare with an earlier day, a hollow diamond
  and a thin line show where things stood. On a phone the rows are a list in words.
- **Filters** keep a project, a person or a status. A milestone stays while anything under it fits, and its risk is
  judged by all its work, shown or not. A link keeps filters and zoom.
- **A project's row in the portfolio** says how many milestones it has, how many are late or at risk and how many still
  wait for a due day, its priority, SPI and CPI, and whether it has [problems](../problems.md). «Unpaid» marks one with
  no payment.
- **Who may.** Whoever has «Plan and dates» in their role, for the projects they are given: from the start every ready role
  but a client. Coins are for those who see money.
- **With an agent.** `read_plan` gives the tasks, their days, the links between them and the problems. It does not name the
  critical path or a project's SPI and CPI.

## Not yet

- Any project but a running one in the «Stage» filter (#546), and every cancelled Jira task apart from a done one (#411)
- Jira's sprints and versions on the chart (#413), and who answers for a milestone (#534)

Where the truth is:
[what is drawn](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/design-system/bundle.js),
[the critical path](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/criticalPath.ts).
