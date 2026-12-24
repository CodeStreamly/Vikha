# One task, one agent, one copy of the repository

- The copy is a worktree on the Mac (the `worker` subagent, brought in by the skill `bring-in-a-worktree`) or a cloud
  session. Independent tasks run at the same time; a task that needs another waits on it through the issue's
  `blocked by` (the skill `move-a-task`), never by an agent watching another.
- The main session shares work out unasked: at a session's start, when a task goes to the gate and when a worker ends,
  the board's tasks that wait on nobody go to workers, up to three at once. The gate, the commits, the board and the
  owner stay with it; its report says who works on what, or why nobody does.
- The stages of one big task run in parallel once the contract between them is in as code (the skill
  `create-business-requirements`, step 7); never one agent per layer of the same app.
- Tasks that change mostly the same files go to one agent, one after the other; a few shared lines are merged and are
  no reason to wait.
- The main copy is never taken back to an earlier state: unfinished work starts in its own copy. What must still leave
  it is first kept whole under a ref, and the owner is told beforehand what is set aside and the command that brings
  it back.
- Work is finished when its result is in (the commit on `main`, the pull request merged, the document accepted by the
  owner), not when it is handed over; its task and its thread stay open until then.
- A second session that did not write the change is the independent reviewer; the one that wrote it is not.
- Whoever writes code or judges runs on `opus`; a helper that only reads and returns facts with file and line may run
  on `sonnet` at medium effort, both named in its call, its task saying to change nothing. Files name the alias, never
  a version.
