# One task, one agent, one copy of the repository

- The copy is a worktree on the Mac (the `worker` subagent, brought in by the skill `bring-in-a-worktree`) or a cloud
  session. A task that needs another waits on it through its card's blockers (the skill `move-a-task`).
- **A helper in its own worktree writes the code** of each card, unasked, as many as `workflow/finish-before-starting.md`
  leaves room for; how one is briefed: the skill `bring-in-a-worktree`. The main session plans, reads what comes back,
  makes only changes of a few lines, and keeps the gate, the commits, the cards and the owner.
- The stages of one big task run in parallel once the contract between them is in as code; never one agent per layer.
- Tasks that change mostly the same files go to one agent, one after the other.
- The main copy is never taken back to an earlier state: unfinished work starts in its own copy. What must still leave
  it is first kept whole under a ref, and the owner is told beforehand what is set aside and the command that brings
  it back.
- The independent reviewer is a session that did not write the change.
- Whoever writes code or judges runs on `opus`; a helper that only reads may run on `sonnet` at medium effort. Files name
  the alias, never a version.
