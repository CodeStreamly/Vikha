---
id: VK-38
created: 2026-12-10
needs: []
milestone: Foundation
design: none
---

# Each agent in its own worktree

**Why.** Two agents in one working copy edit the same files, and one red half blocks the other's commit: the commit
gate lets a commit through only for the tree of the last full green `bash scripts/quality.sh`. Claude Code can run a
subagent in its own git worktree (Agent tool, `isolation: "worktree"`). Each agent then gets its own copy and its
own green run, and its own commit on a branch that is merged when it is green.

**What.**

1. A fresh worktree is ready to work: the hooks need the repository's `.venv` and the web and server packages their
   `node_modules`. `bash scripts/setup.sh` already installs them (the VK-36 agent ran it by hand in its worktree); a
   `WorktreeCreate` or `SessionStart` hook runs it in a new worktree (check the hook docs via Context7). Until it
   has run, the hooks fail closed, as they do now.
2. The running app stays one: only the main working copy runs `compose.yaml` on port 63200. A worktree runs tests and
   `quality.sh`, never a second app on the same port or the same compose project name.
3. The local database is shared and holds live data: a worktree's tests use their own throwaway database or schema,
   never the live one.
4. The guard manifest, the green tree and the hooks work the same in a worktree as in the main copy (paths come from
   the worktree's root, not a fixed folder).
5. A rule in `.claude/rules/workflow.md`: parallel agents each start in their own worktree; the main session merges
   each branch after its green run. In its worktree an agent may run git on its own branch (read, add, commit through the
   gate); it never pushes, merges or touches another branch. Until then a brief's "no git" covers read-only
   commands too.
6. A project subagent in `.claude/agents/` with `isolation: worktree` in its front matter, so the main session started
   in the repository hands each task to its own worktree without being told every time. An agent the owner wants to
   watch or talk to directly starts in its own terminal workspace with `claude --worktree <task>`.
7. The old `.claude/worktrees/vk-36-guards` worktree is removed by the owner (the agent never deletes).

**Done when.** Two agents run in two worktrees at once, each gets a green `quality.sh` and a commit on its own
branch, the app on 63200 keeps running from the main copy, and the merge is clean; every new hook or script is tested.
