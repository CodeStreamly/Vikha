# How work is done

## Tasks

- `Docs/Tasks/Backlog/VK-<n> <title>.md` → when done, `git mv` to `Docs/Tasks/Done/` unchanged. No epics, no stages.
- A new task is cut only from an agreed decision or a design record; anything else is a question to the owner.
- VK-15, then VK-16 come first (`Docs/Stack.md` → Order of work); the product tasks follow on the new stack.

## Done means

1. The task's «Done when» holds, seen in the running app where it shows on the page.
2. `bash scripts/quality.sh`: every stage green (each stage's log in `.quality-reports/`). A full green run records
   the tree it checked; the commit gate (`.claude/settings.json` → `scripts/checks/commit_gate.py`) denies an
   agent's `git commit` while the working tree differs from it and a `git push` while HEAD's tree does. Change
   anything after the run, run it again. Commit everything the run checked (the gate cannot see a partial commit).
3. Docs follow the code: `README.md`, `apps/gantt/README.md`, these rules, when what they say changed.
4. One commit per task, message in English, the task id first (`VK-3: ...`); pushed to `origin main` (this
   repository is the owner's, private). Never force-push, never rewrite history.

## Running it

- `supabase start --workdir apps/gantt` (the database, local Supabase; Studio at http://127.0.0.1:63223), then
  `cd apps/gantt && docker compose up -d --build` (OrbStack): https://vikha.local, http://127.0.0.1:63200. The
  server and the page reload by themselves on a change; rebuild only when a lock file changes.
- The workspace comes from `apps/gantt/.env` (git ignores it; `.env.example` lists the keys). It points at folders
  outside the repository for secrets, the team file, payments and backups. Never copy anything from them into git.

## Never

- Secrets, tokens, money records, payments files or database dumps in git.
- A company's, client's or person's real name in code, tests, docs or commit messages.
- Deleting data: the database is the owner's; migrations only add or move, with a way back.
- Writing to Jira unless the workspace's «both ways» setting is on and the use case is a board move.
