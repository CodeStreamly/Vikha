# One task, one agent, one copy of the repository

- One task, one agent, one copy of the repository: a worktree on the Mac, a cloud session in the cloud. Two agents
  never share a working copy.
- Tasks that do not depend on each other run at the same time, each with its own agent. A task that needs another
  waits on it through the issue's `blocked by` (the skill `move-a-task`), never by an agent watching another.
- Tasks that change the same files (a lock file, a shared config, the same rule) go to one agent, one after the
  other; the open pull requests are the list of who works on what.
- A piece of work is finished when its result is in: the commit is on `main`, the pull request merged, the owner
  accepted the document. Handing it over is not finishing it, so its task, and the thread or session that carries it,
  stays open until then.
- A second session that did not write the change is the independent reviewer; the one that wrote it is not.
- On the Mac each task goes to the `worker` subagent in its own worktree; the main session brings it in, gates and
  commits it: the skill `bring-in-a-worktree`.
