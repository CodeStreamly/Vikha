# Every ask of the owner becomes items in the session's task list

The owner follows the agent's work in Claude Code's task list (Ctrl+T); the task files (`workflow/task-copy.md`) are the project's
work, this list is the session's. It is shared across sessions (`CLAUDE_CODE_TASK_LIST_ID=vikha` in
`.claude/settings.json`), so a new session finds the open items.

- Every ask of the owner becomes items before the work starts; the item worked on is `in_progress`, named in plain
  words by what it does. Middle-level items: one per step of a feature, never one per file.
- A question from the owner is answered and the open items go on in the same turn. A finished item is no reason to
  stop either: its report is a line or two, and the next open item starts in the same turn. A turn ends only when he
  says stop, wait or pause, when every open item waits on someone else (a subject starting "⏳ WAITING ON <whom>"), or
  when none is left.
