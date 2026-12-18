# Done means seen in the app, the gate green and one commit per task

1. The task's «Done when» holds, seen in the running app where it shows on the page. An agent working in
   the background checks the page with Playwright (its own browser, no one watching); an agent working with the owner
   uses the owner's Chrome through the Claude in Chrome plugin (`mcp__claude-in-chrome__*`), also for sites he is
   signed in to.
2. `bash scripts/quality.sh`: every stage green (each stage's log in `.quality-reports/`). A full green run records
   the tree it checked; the commit gate (`.claude/settings.json`, git's `.githooks/pre-commit` →
   `scripts/checks/commit_gate.py` and `.githooks/pre-push` → `scripts/checks/push_gate.py`) denies a `git commit` while the working tree differs from it and a `git push` while HEAD's tree is no tree a green run checked in any copy (worktrees included). Change
   anything after the run, run it again. Commit everything the run checked (the gate cannot see a partial commit).
3. A fix, or a change to existing behaviour, went through the skill `check-a-fix`, and the report names what it
   reached and what was checked.
   The report ends with «Noticed along the way» (`agents/defects.md`).
4. Docs follow the code: `README.md`, `Docs/`, `apps/gantt/README.md`, these rules, when what they say changed.
   A task that brings something a person keeps in Vikha (a new table, a new screen's records) also adds it to the
   demo studio (`server/src/infrastructure/demo/`), put in through its own use case at the demo's first start, so
   every screen of a new copy is filled.
5. One commit per task, pushed to `origin main` (the owner's repository); a cloud session opens a pull request
   instead (`agents/cloud-sessions.md`). Never force-push, never
   rewrite history (enforced by `scripts/checks/history_guard.py`).
6. A branch is deleted as soon as it is merged, on GitHub too; only
   `main`, release-please's branch and branches with unmerged work stay. GitHub deletes a pull request's branch
   when it merges (Settings → General → Automatically delete head branches, kept on); a branch merged without a pull
   request is deleted by hand.
