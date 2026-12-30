---
title: 'Deciding on a problem'
description: 'How a problem is taken off the list, how a check is switched off, how both come back, and who may.'
---

A problem leaves the list by itself once its cause is gone. Until then you may decide on it.

- **Not a problem.** «Not a problem…» in its menu takes it off the list for everybody, with the reason. It is back once a
  day, a sum, a person or a status it names changes, or its hours change by about ten. One more day late is no change,
  nor is a task blocked again later.
- **Switch the check off.** In the same menu, for one project or the whole company. «Over the weekly norm» belongs to
  no project, so only the switch for the whole company takes it away.
- **Dismissed often.** Once three problems of one kind were dismissed, Vikha asks whoever may switch the check off for
  the company whether it is needed: «Keep» closes the question, «Switch the check off…» does it.
- **Take it back.** «Not shown» under the list says who decided, when and why, with «Bring back» and «Switch on».
- **Mark the work.** In its window: «Shared task» stops «Nobody assigned» and «Hours of the wrong person»; on a
  milestone «Lives without a date» stops «Milestone with no due date».
- **The limits.** The company's settings, «Rules», say after how many days «blocked» is too long, or what overload is.
- **Who may.** Whoever may edit the chart and, about money, whoever may edit the money: from the start the owner and
  managers, and finance about money alone. For the whole company, and for «Over the weekly norm», one must see every
  project; to switch a check off for the company, also be allowed to change its settings: from the start the owner.
  Others only read.
- **With an agent.** `read_plan` lists the problems; `dismiss_problem`, `switch_check` and `mark_task` decide under
  your rights.

## Not yet

- A task blocked again listed again (#796); «Hours of the wrong person» not back with each hour logged (#795)
- «Over the weekly norm» switched off for one project: offered, and changes nothing (#793)
- «Shared task» for a team member: offered, and refused when saved (#794)
- Limits that differ from project to project (#506)
- A milestone's day said to be not agreed, with when to look again (#553)

Where the truth is:
[who decides](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/deciding.ts),
[when it is back](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/problemDecisions.ts).
