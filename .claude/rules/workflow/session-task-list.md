# Every ask of the owner becomes items in the session's task list, named so he reads them at a glance

- The owner follows the work in Claude Code's task list (Ctrl+T), shared across sessions
  (`CLAUDE_CODE_TASK_LIST_ID=vikha`). Every ask becomes items before the work starts, one per step of a feature, never
  one per file.
- **A name he reads at a glance**: in his language, `#<issue>: <what a person gets>` in plain words. No commit, pull
  request or stage numbers, no file names, no check results. A name changes only when the step changes; how the
  work goes is told in the answer, never added to the name.
- **`in_progress` is every item whose work runs now**, the main session's or a worker's; one whose work runs
  elsewhere ends with who runs it, in his language (a worker, a check that runs).
- The list shows items in the order they were made, so every report to him names what is in progress and what comes
  next, in the order it will be taken.
- A question from the owner is answered and the open items go on in the same turn; a finished item is reported in a
  line or two and the next starts. A turn ends only when he says stop, wait or pause, when every open item waits on
  someone else (a subject starting "⏳ WAITING ON <whom>"), or when none is left.
