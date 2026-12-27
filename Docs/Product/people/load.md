---
title: 'How the load of a week is worked out'
description: 'Which hours a week of a person counts, what they are set against, and when the week is an overload.'
---

On «People» a week of a person reads like «9/38 h»: its hours, and the norm, the hours they can work in it. So you see
who has too much and who has room, among those with open work: a person with none has no row.

- **Hours.** A past week counts the hours logged, a coming one those planned, this week the larger of the two. The cell
  of this week writes what is logged so far, unless the week is an overload.
- **Planned.** An open task gives its person the estimate less the hours spent, evenly over the days they work from its
  start to its due day; one whose sub-tasks are estimated counts by them alone. With no estimate it counts nothing.
  From Jira only the estimates of sub-tasks are read.
- **A day is missing.** Without a start or a due day a sub-task goes by its task's days and, like any task, by its
  milestone's. With none it counts nothing.
- **Late work.** What falls on a past day is not moved ahead. Of 40 hours over two weeks with 20 spent in the first,
  the second week shows 10, not 20, and a task due last week adds nothing to this one.
- **Norm.** The working week on the person's card. Without one, Monday to Friday: by their hours a month in «Set up
  people», else by the weekly hours in the copy's team file, else 40.
- **Days off.** Approved time off and public holidays, by the person's country or else the company's, lower the norm. A
  request not decided lowers nothing. Work planned on those days stays in the week.
- **Overload.** More than the share of the norm the company allows, from the start the whole norm. Nadia works 40 hours
  a week and has 40 planned: with a holiday it reads «40/32 h», overload. Under a lower share it is underload.
- **Problems.** Overloaded weeks from this one on are listed, as many weeks ahead as the company sets.
- **Who may.** Everybody given «Load» sees it, from the start all but clients. The owner and managers set a person's
  working week and country; the owner sets the limits and the hours a month.
- **With an agent.** `read_people` tells weekly hours, the hours a month where the company set them, working weeks,
  countries and time off, `read_plan` the tasks and the overloaded weeks among the problems. No tool tells the load of
  every week or the company's limit.

## Not yet

- Late work moved ahead (#790); a person's hours a month counted in the problems (#403) and told to an agent (#797)
- The whole load for one who sees only some projects: today they see the hours of those alone (#439)
- Projects marked paused or closed, whose planned work then loads nobody (#546)
- Reviews asked of a person: «Rules» has a setting for their hours, and no week counts them (#280)

Where the truth is: [the load](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/load.ts),
[the planned hours](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/workload.ts),
[the norm](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/capacity.ts).
