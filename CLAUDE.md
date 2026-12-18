@AGENTS.md

# Claude Code only

Everything above is for every agent. What only Claude Code adds:

- **Hooks** are wired in `.claude/settings.json`, five of them: `database_guard.py` (no write to the production
  database, Bash and the Supabase tools), `history_guard.py` (no rewritten git history), `commit_gate.py` (a commit
  only after a green quality run), `migration_docs_guard.py` (a migration or its rollback only after this agent asked
  Context7 how, within the hour), and the worktree scripts. Changing the settings asks the owner (`permissions.ask`).
- **Sandbox**: every Bash command runs in Claude Code's sandbox (`.claude/settings.json` → `sandbox`, strict): it
  cannot write the green records, `.githooks/`, `scripts/quality.sh`, the hooks' code (`scripts/checks/`, changed
  with the Edit tool), `.venv` or `.git/config`, and cannot reach GitHub. Run
  the gate exactly as `bash scripts/quality.sh` (no `cd`, no pipe): only that form runs outside the sandbox and can
  record a green run; each of its stages runs under its own Seatbelt profile (`scripts/checks/stage_sandbox.py`),
  so the code a stage checks cannot write the records, git's config and hooks, the gate or the checks. A push runs only from the main copy (`commit_gate.py` refuses one from a worktree or
  another clone). Outside it too, only in these exact forms: `git push origin main`, `git fetch origin`,
  `git pull --ff-only origin main`, `gh issue ...`, `gh pr view|list|checks|diff`, `gh run list|view|watch`, `docker compose -f apps/gantt/compose.yaml up -d [--build]`
  (`ps`, `logs`) and `supabase start|stop|status --workdir apps/gantt` (`sandbox.excludedCommands`), and
  `.venv/bin/python scripts/checks/tasks_pull.py [start|pause <n>]`, the only writer of the task copy in `Docs/Tasks/` (an
  Edit there is denied) and, with `start` or `pause`, of a card's move; and
  `.venv/bin/python scripts/checks/release_merge.py`, which merges release-please's pull request and no other
  (`.claude/rules/versioning/`); and `.venv/bin/python scripts/checks/design_pull.py`, which brings the designer's
  clone up to its origin (`.claude/rules/design/`; a `git -C` call always stays in the sandbox); and
  `.venv/bin/python scripts/checks/worktree_done.py <name> [<commit>...]`, which removes an agent's worktree and its branch only
  when everything it changed is in `origin/main` (`.claude/rules/agents/parallel-work.md`); and
  `.venv/bin/python scripts/checks/dev_migration_undo.py <version>`, which undoes a migration in the local
  development database only (`.claude/rules/database/migrations.md`).
- **pnpm in the sandbox** installs only when it is told where its store is: with no `storeDir` it probes the folders
  above the project, the sandbox refuses the write, and pnpm falls back to a store inside `node_modules` and tries to
  recreate it. Each machine sets its own store in `.claude/settings.local.json` → `env`:
  `"pnpm_config_store_dir": "<home>/Library/pnpm/store"` (macOS; `~/.local/share/pnpm/store` on Linux).
- **Rules** in `.claude/rules/` are read recursively, one rule per file; a rule with `paths:` in its front matter
  loads only when matching files are touched. **Skills** in `.claude/skills/` load when their description fits the
  work. How a rule is written: `.claude/rules/agents/writing-rules.md`.
