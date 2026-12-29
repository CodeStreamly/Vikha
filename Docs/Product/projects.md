---
title: 'Projects and the chart'
description: 'The portfolio and the Gantt chart: milestones on a timeline, how a project stands against its plan, and what moved.'
---

The portfolio shows every project you may see on one timeline, with its milestones and payments. The Gantt chart opens
the work under them.

- **How a project stands.** The planned, earned and spent hours, and two figures from them: SPI says whether it is behind
  its plan, CPI whether it takes more hours than estimated. The forecast says how many hours it will end with.
- **The critical path.** The chart marks the work that sets the end day of a milestone.
- **What if it slips.** In a task you try a later finish and see which tasks and milestones it would push. Nothing changes
  until you press «Move»: then the tasks kept in Vikha take their new days.
- **What moved.** «Compare» sets the chart against an earlier day. The change log lists the date changes since that day.
- **The figures as charts.** Under «Status reports»: earned value, money by month, margin and load.
- **A project of your own.** Whoever may make projects presses «New project» in the portfolio. Kept «In Vikha», it has a name,
  a short code, a start and a deadline; its milestones and tasks are made here, and it takes purchases and payments
  already in Vikha. Its tasks are numbered by the code: `HS-1`, `HS-2` for «Harbor site». With none given, Vikha makes
  one of the name.
- **A project from Jira.** Choose «Together with Jira» and pick one of the projects Jira shows. It takes that project's
  name and key unless you type your own; its tasks and dates are read from Jira and changed there. One already in Vikha
  is named and cannot be picked. With no Jira connected, who may change the settings is led to connect it and back, with
  all that was typed kept; anybody else reads who can.
- **A payment of no project.** «Payments off the chart» lists those filed under a name Vikha does not know. You give one
  to a project, or to a «New project…» of that name, which takes the payment at once.
- **Names.** A project can be renamed and keeps the names it had, so its payments stay with it.

More: [How do I read the chart?](projects/chart.md),
[Is the date of a milestone still real?](projects/milestone-date.md) and
[When will a milestone likely be done?](projects/likely-day.md)

## Not built yet

- Charts with every figure they need: the margin leaves out what people are paid (#98)
- Dates approved at the start, so that a moved date does not hide a delay (#479)
- A lead, a running, a paused and a closed project told apart (#546)
- Closing a project with its final report (#526)
