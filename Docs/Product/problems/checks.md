---
title: 'Which problems Vikha looks for'
description: 'What each check means, and when it finds something.'
---

«Problems» in the side menu lists each problem under the name of its check; a click opens the work, the payment or the
person. You see those of your own projects, about money only if you see money, about hours only if you see the load.
What you can do about one: [Deciding on a problem](deciding.md). An agent reads the list with `read_plan`.

- **A payment**, once the day it is [expected](../money/expected.md) by its contract or invoice has passed. «Payment
  not confirmed»: nothing came. «Payment overdue»: somebody said, on that day or later, that it has not come. «Payment
  came in part». One with no amount, in question or taken out is none of these.
- **Its papers.** With a tracker, «No invoice task» and «Invoice due date off the contract»: the task and the money
  differ in the day. «No rate for the payment day»: money came in another currency than the reports, with no
  [rate](../money/rates.md).
- **Late work.** «Overdue and not done»: the day of a milestone or a task has passed or, when a task has none, its open
  milestone's. A late sub-task is not listed. «Blocked too long»: a task, not a sub-task, blocked for more working days
  than the company allows, unless it gives no reason and a linked task still holds its start.
- **Behind.** «Milestone behind its plan or over its hours»: the work done is worth under 0.9 of the hours planned by
  today (SPI) or of those spent (CPI), once these are 8 or more. Without estimates it is not judged; work nobody gave a
  day is never behind.
- **People.** «Nobody assigned»: the work is in progress, or its milestone is near or past. «Over the weekly norm»:
  this week, or one of the next the company looks at, holds more of the person's [norm](../people/load.md) than
  allowed. «Planned on a day off»: work with its own start and due day stands on a whole day of their approved time
  off.
- **Order.** «Ends after its milestone», «Sub-task ends after its parent», «Starts before its blocker ends», «Milestone
  with no due date», «Milestone closed with work open», and of a sub-task «In progress with no estimate».
- **Mistakes in the tracker.** «Item and sub-tasks disagree»: one side is done, the other is not. «Hours of the wrong
  person»: most hours of a sub-task are not its assignee's. «Work made twice»: two open tasks of a project with one
  title, made a week or more apart.

## Not yet

- Checks that find nothing yet, among them «Work with no charter» (#31), «Closed with no hours» (#134), «Time to
  invoice» (#21)
- Problems of a paused or closed project left out (#546)

Where the truth is: [the checks](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/problems.ts),
[dates](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/dateProblems.ts),
[money](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/paymentProblems.ts).
