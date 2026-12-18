# Every ask of the owner becomes items in the session's task list

- The owner follows the work in Claude Code's task list (Ctrl+T), shared across sessions
  (`CLAUDE_CODE_TASK_LIST_ID=vikha`). Every ask becomes items before the work starts, one per step of a feature, never
  one per file; the item worked on is `in_progress`, named in plain words by what it does.
- A question from the owner is answered and the open items go on in the same turn; a finished item is reported in a
  line or two and the next starts. A turn ends only when he says stop, wait or pause, when every open item waits on
  someone else (a subject starting "⏳ WAITING ON <whom>"), or when none is left.
