# Tasks

Vikha's own tasks, one Markdown file each; on the GitHub board each task's issue sits under one epic
(`.claude/rules/workflow.md` → Tasks). No stages: a task is in `Backlog/` until it is done, then it
moves to `Done/` (`git mv`) unchanged. Search `Done/` before starting something next to it.

- File name: `VK-<n> <title>.md`; the next number is one more than the highest in both folders.
- Front matter: `id`, `created`, `needs` (ids that must be done first, may be empty), `milestone` (below),
  `design` (the designer's thread or drop it builds on, or `none`).
- `milestone`: the stage of the roadmap the task belongs to, one of, in order: **Foundation**, **Money and load**,
  **Workspace and access**, **Tasks**, **Project management**, **Agent**, **Team and knowledge**. A new milestone is added to `MILESTONES` in
  `scripts/checks/roadmap.py` first.
- The README's roadmap is drawn from these files: after adding, moving or changing a task, run
  `uv run python scripts/checks/roadmap.py write`. The quality stage `roadmap` fails when the README is out of date,
  a task has no milestone or an unknown one, or a `needs` id does not exist or forms a cycle.
- Body, short: **What**, **Done when**, **Out of scope** (only when it helps).
- A task is cut from an agreed decision or a design drop; anything not agreed is a question to the owner, not a task.
