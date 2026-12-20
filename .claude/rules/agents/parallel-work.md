# One task, one agent, one copy of the repository

- One task, one agent, one working copy: a worktree on the Mac (the `worker` subagent, brought in by the skill
  `bring-in-a-worktree`), a cloud session in the cloud. Independent tasks run at the same time; a task that needs
  another waits on it through the issue's `blocked by` (the skill `move-a-task`), never by an agent watching another.
- The stages of one big task run in parallel once the contract between them is in as code (the skill
  `create-business-requirements`, step 7); never one agent per layer of the same app.
- Tasks that change the same files (a lock file, a shared config, the same rule) go to one agent, one after the
  other; the open pull requests are the list of who works on what.
- Work is finished when its result is in (the commit on `main`, the pull request merged, the document accepted by the
  owner), not when it is handed over; its task and its thread stay open until then.
- A second session that did not write the change is the independent reviewer; the one that wrote it is not.
