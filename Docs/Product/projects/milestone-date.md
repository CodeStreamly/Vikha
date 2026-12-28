---
title: 'Is the date of a milestone still real?'
description: 'Where the day of a milestone comes from, what makes it late or at risk, and how you see that it moved.'
---

You see the day each milestone is due, whether the work under it fits that day, and how often the day was moved.

- **Where the day comes from.** In Jira a milestone is an epic, and its day the due date: moved there, it comes with the
  next reading of the [tasks](../tasks.md). One [kept in Vikha](../tasks/in-vikha.md) you move here.
- **Late.** The day has passed and the milestone is not done. An open task under it with no day of its own is late too.
- **At risk.** An open task under it ends after its day, or starts before the task it waits for has ended. A sub-task
  alone does not put it at risk: one that ends after its task is among the [problems](../problems/checks.md). A
  milestone done or cancelled is neither late nor at risk.
- **How both look.** The diamond is red with «!», and its name says which of the two. What you put away in «Problems»
  is no risk any more.
- **No day.** There is no diamond. The row of an open milestone says «No day yet», and it is a problem until it gets a
  day, you choose «Lives without a date» in its window, or you say in «Problems» that it is not one. A project whose
  «Deadline» is ongoing work is not asked for days.
- **Ongoing work.** An epic whose name ends in «— LOE» is no milestone: it has no diamond and is never late.
- **A moved day.** Its row on the Gantt chart says «moved 2×». The first day a milestone gets is no move, nor is a day
  taken away and given back. Its window gives the first day, the day now and each move with who made it.
- **What a move hides.** A milestone moved past today is late no more, and no problem says so: look at these marks, or
  at the «Change log», which lists every moved day and who moved it.
- **Its payment.** Money due after the milestone and not invoiced yet is counted from this day and, once the milestone
  is done, from the day it was closed: [When money is expected](../money/expected.md).
- **Who may.** Whoever sees the chart sees this, in the projects open to them; the payment only those who see money.
  «Lives without a date» is for those who may change the chart: from the start the owner and managers.
- **With an agent.** `read_plan` gives the day, its history and the problems; `change_task` moves the day of one kept in
  Vikha; `mark_task` says that a milestone needs no day. One that listens is told when a day moves (`milestone.moved`)
  or passes (`milestone.late`).

## Not yet

- Dates approved at the start, so that a moved date does not hide a delay (#479)
- «Not agreed» as the answer to a missing day, with whom you asked and when to look again (#553)
- A day forecast from the pace of the team (#287), and which epics are milestones, confirmed by you (#587)
- The client's acceptance of a milestone, step by step (#21)

Where the truth is: [when it is late](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/overdue.ts),
[what breaks its day](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/dateProblems.ts).
