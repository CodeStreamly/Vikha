---
id: VK-28
created: 2026-12-09
needs: [VK-26, VK-2]
milestone: Tasks
design: canvas-2026-12-09-leaving-jira-review (J5); docs/backend.md 5
---

# Leaving Jira project by project

**What.** `onMoveFromJira(projectIds, {by, tracker})`: take those projects over whole - milestones, tasks,
sub-tasks, worklogs, comments, change history as they are now, Jira's statuses Vikha lacks mapped by
`GanttItems.FROM_JIRA` - stop refreshing them, set their plans' tracker and return `{plans}`; nothing is written to
Jira during the move. Jira switched off for the workspace: copy / hide / archive.

**Done when.** One real project moves to Vikha and its plan, hours and P&L read the same as before the move; a
second run does nothing twice.
