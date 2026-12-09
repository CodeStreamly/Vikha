---
id: VK-26
created: 2026-12-09
needs: [VK-16]
milestone: Tasks
design: canvas-2026-12-09-tasks-in-vikha (J1, J2); docs/backend.md 2
---

# Tasks kept in Vikha

**What.** A project's management plan says where its tasks are kept (`plans[].tracker`: jira / vikha / mirror,
`onPlanSave`). A project kept in Vikha stores its items in our database (`onItemSave`: item.create / edit /
comment), in the GanttItem shape plus `description`, `comments`, `estimateAt`, `remaining`, `ai`; `history` stored as
sent; the item's key from the page, the workspace prefix and the next number. Such a project is not refreshed from
Jira; with `mirror` every saved change is copied to Jira after the save (a failed copy is logged and retried, the save
stands).

**Done when.** On a project kept in Vikha the owner creates a task and a sub-task, edits, comments and moves it on
the board; a reload shows it all with its history; with `mirror` the same change appears in Jira.
