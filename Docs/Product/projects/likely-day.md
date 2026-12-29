---
title: 'When will a milestone likely be done?'
description: 'The likely days of each open milestone, counted from how many tasks its project really finishes in a week.'
---

Beside the planned day of a milestone you see when it is likely to be done at the pace the project has now, as a range
of days.

- **Where.** Open the project in the menu, then «Schedule» and «Flow». Each open milestone has a row: its planned day,
  the tasks left, the tasks done a week, the likely days and how it stands, in words.
- **How it is counted.** From the tasks the project finished in the last six weeks. The work of its earlier milestones
  comes first. The better weeks give the first day, the worse ones the last; where they are alike there is one day.
- **«On time», «At risk», «Late».** The likely days end by the planned day, have it inside them, or all come after it.
- **When no day is given.** «No pace yet»: nothing was finished in those six weeks. «Stalled»: nothing for two weeks.
  «Nothing left»: every task under it is done.
- **What moves it.** A task finished brings the days nearer, a task added moves them away. The planned day never moves by
  itself: [Is the date of a milestone still real?](milestone-date.md)
- **Who may.** Whoever has «AI agents» in their role, in the projects open to them: from the start not an observer, nor a
  client.
- **With an agent.** No action gives the likely days; `read_plan` gives each task with the day it was closed.

## Not yet

- The figures above the table, about pull requests, once GitHub is connected (#286)

Where the truth is: [the day a task was closed](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/infrastructure/atlassian/issues.ts);
the days themselves are counted by the design system.
