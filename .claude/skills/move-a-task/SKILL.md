---
name: move-a-task
description: Move a Vikha task across the GitHub board - start it, close it with the commit, release, block, pause or bring it back, and pull the task copy. Use when taking, finishing, blocking or pausing a board issue.
---

# Moving a task across the board

1. **Start**: `.venv/bin/python scripts/checks/tasks_pull.py start <n>` moves its card to In Progress and pulls
   the copy; its steps become items of the session's task list (`workflow/session-task-list.md`).
2. **Work**: every `feat`, `fix` or `perf` commit says `Refs #<n>`; the last one `Closes #<n>`.
3. **Done**: the push to `main` closes the issue (`Closes #<n>`): the `commits` workflow's job `close-issues` closes
   each issue the new commits close, with a comment naming the commit (`scripts/checks/closed_issues.py`; GitHub reads
   the footer but leaves the issue open here). The next pull moves the card to Done (`scripts/checks/board_closed.py`:
   the board's _Item closed_ does not answer a close made by the workflow's token). Pull the copy.
4. **Released**: once a release carries it, a pull after `git fetch --no-recurse-submodules origin` moves the card to
   Released and writes the version into its field `Release` (the first `vikha-v<version>` tag whose commits hold the
   closing one; for an issue closed by hand, the first release made after its close: `scripts/checks/released.py`). An
   issue closed as not planned or as a duplicate goes to **Cancelled**, which the board's default view hides.

- **Todo** holds only what can be taken now. **Blocked** is a task that waits on another: the link is the issue's
  `blocked by` (`gh issue edit <n> --add-blocked-by <m>`; a person's step is a task too), and every pull moves the
  card by it, to Blocked while a blocker is open and back to Todo once all are done (`scripts/checks/board_blocked.py`).
- **Paused**: put aside on purpose. The reason comes first, as the issue's last comment
  `gh issue comment <n> --body 'Paused: <why>'`, then `tasks_pull.py pause <n>`, which refuses one without it;
  `start <n>` brings it back.
- **To the designer**: `tasks_pull.py design <n>` sets the card to Elicited, on the board's Design view, where the
  design session takes it. While that session is running, the two may also talk directly; what they settle is written
  into the issue. What the card must hold first: `design/when-the-design-lacks-something.md`. A screen built before
  its design: `code-documentation/design-marks.md`.
- The board's own automations this relies on (Project 1 → Workflows), kept on: _Item closed_ → Done, _Item added
  to project_ → Todo, _Auto-add sub-issues to project_; _Pull request linked to issue_ → In Progress and _Pull
  request merged_ → Done when a pull request is used. On the Mac a pull request is not needed for a task: one is opened
  only when the owner wants a review (`workflow/pull-request-review.md`); a cloud session always opens one
  (`agents/cloud-sessions.md`).

The task copy in `Docs/Tasks/`: `.claude/rules/workflow/task-copy.md`.
