---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'ee/**'
  - 'deploy/**'
  - 'Docs/**'
  - 'README.md'
---

# Product decision: tasks

- Sources are **connectors**: Jira first (read-only by default; «both ways» is a workspace setting), others later.
  A team may also keep its tasks in Vikha itself, or mix both, and leave a tracker step by step.
- **Spaces**: besides the shared project tasks, anyone adds their own space to the side menu. A space has members;
  nobody else sees it or anything in it, the workspace owner included: not in counts, search, history,
  notifications or exports. Links from a space to project tasks are seen only by its members. A space is handed
  over and handed back by hand. The PM's own tasks live in the PM's space.
- Recurring tasks repeat like Google Calendar; missed repeats do not pile up.
