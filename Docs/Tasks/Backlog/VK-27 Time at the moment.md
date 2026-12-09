---
id: VK-27
created: 2026-12-09
needs: [VK-26]
milestone: Tasks
design: canvas-2026-12-09-tasks-in-vikha (J3, J4)
---

# Time at the moment

**What.** `timers` with `onTimerSave` (timer.start; timer.stop arrives with `stopped: true`: delete it; one
timer per person) and worklogs written in Vikha (`onWorklogSave`, worklog.add: Jira's worklog shape plus `id`,
`enteredAt`, `source`, `note`). The item comes back with `spent` = the sum of its worklogs. VK-12 (time from the
agent's work) later writes through the same handler.

**Done when.** A person starts a timer on a sub-task, stops it, and the minutes become a worklog; a worklog written
by hand three days late shows in «Time written late».
