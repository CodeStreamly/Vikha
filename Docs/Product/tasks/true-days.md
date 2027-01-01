---
title: 'When did the work on a task begin and close?'
description: 'The day the work on a task kept in Vikha began and the day it closed: how Vikha counts them, and how to say the true ones.'
---

Every task kept in Vikha has the day its work began and the day it closed. Vikha counts both from the task's statuses,
and an AI agent says the true ones for work done before it was written here.

- **The day it began.** The day the task first came to a status of work: in progress, in review or waiting. A task made
  straight in such a status began the day it was made, and one made finished has no beginning until somebody says it.
- **Straight to done.** A task moved from «Backlog», «To Do» or «Blocked» straight to done began the day it closed. One
  cancelled before anybody took it never began.
- **The day it closed.** The day it came to a status that means done or cancelled.
- **Opened again.** The task loses the day it closed and keeps the day it began.
- **Saying the true days.** They are never later than today: a task typed in on 3 December as done can say 5 to 9
  October. Taken back, they give way to the days Vikha counted. A beginning it counted is never later than the closing.
  The form on the page does not ask for them.
- **The payment of a milestone.** When a milestone is said to have closed earlier, its payment is expected earlier too:
  [When money is expected](../money/expected.md)
- **Who may.** A milestone's days are said by whoever may change the plan; any other task's by whoever may change tasks.
- **With an agent.** Only an agent says them, under your rights: `change_task` takes `began` and `closed`.

Where the truth is: [the days counted](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/daysOfWork.ts),
[the days said](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/sayingDays.ts).
