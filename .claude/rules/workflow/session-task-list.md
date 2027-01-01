# The session's task list holds the work on the way, named so the owner reads it at a glance

- The owner follows the work in Claude Code's task list (Ctrl+T). It holds only what is on the way and what comes next,
  one item per step; the rest, what he dictates too, is a card alone.
- **A name he reads at a glance**: in his language, the card's key first, `VH-<n>: <what a person gets>`, with
  `⏳ <whom it waits on> -` after the key while it waits. No commit, pull request or stage numbers, file names or
  check results; it changes only when the step changes.
- **An item never replaces a card**: only a defect fixed in this turn and a step of the session itself (the gate, a
  release, the night push) carry no key (`workflow/tasks.md`).
- **`in_progress` is every item whose work runs now**, a worker's too; one that runs elsewhere ends with who runs it.
- Every report to him names what is in progress and what comes next.
- A question from the owner is answered and the work goes on in the same turn; a finished item is reported in a line or
  two. A turn ends only when he says stop, wait or pause, or when all that is on the way is out or waits.
