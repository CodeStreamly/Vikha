# Every ask of the owner becomes items in the session's task list, named so he reads them at a glance

- The owner follows the work in Claude Code's task list (Ctrl+T), shared across sessions. Every ask becomes items
  before the work starts, one per step of a feature, never one per file.
- **A name he reads at a glance**: in his language, the card's number first, `#<issue>: <what a person gets>`, with
  `⏳ <whom it waits on> -` after the number while it waits. No commit, pull request or stage numbers, file names or
  check results; it changes only when the step changes, and how the work goes is told in the answer.
- **An item never replaces a card**: only a defect fixed in this turn and a step of the session itself (the gate, a
  release, the night push) carry no number (`workflow/tasks.md`).
- **`in_progress` is every item whose work runs now**, the main session's or a worker's; one whose work runs
  elsewhere ends with who runs it.
- The list keeps the order items were made in, so every report to him names what is in progress and what comes next.
- A question from the owner is answered and the open items go on in the same turn; a finished item is reported in a
  line or two and the next starts. A turn ends only when he says stop, wait or pause, when every open item waits on
  someone else, or when none is left.
