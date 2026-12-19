@AGENTS.md

# Claude Code only

- **Hooks** (`.claude/settings.json`; changing it asks the owner): `database_guard.py` (no write to the production
  database, Bash and the Supabase tools), `history_guard.py` (no rewritten git history), `commit_gate.py` (a commit
  only after a green quality run), `migration_docs_guard.py` (a migration or its rollback only after this agent asked
  Context7 how, within the hour), the worktree scripts, and `session_handover.py` (a session started fresh or by `/clear` reads the owner's last words and the open items of the last session).
- **Sandbox** (strict): a Bash command cannot write the green records, `.githooks/`, `scripts/quality.sh`,
  `scripts/checks/` (changed with the Edit tool), `.venv` or `.git/config`, and cannot reach GitHub. The gate runs
  exactly as `bash scripts/quality.sh` (no `cd`, no pipe), the only form that runs outside the sandbox and can record
  a green run; each stage runs under its own Seatbelt profile (`scripts/checks/stage_sandbox.py`). A push runs only
  from the main copy. Outside the sandbox, only these exact forms (`sandbox.excludedCommands`): `git push origin main`,
  `git fetch origin`, `git pull --ff-only origin main`, `gh issue ...`, `gh pr view|list|checks|diff`,
  `gh run list|view|watch`, `docker compose -f apps/gantt/compose.yaml up -d [--build]` (`ps`, `logs`),
  `supabase start|stop|status --workdir apps/gantt`, and `.venv/bin/python scripts/checks/` with
  `tasks_pull.py [start|pause <n>]` (the only writer of `Docs/Tasks/` and of a card's move), `release_merge.py`
  (release-please's pull request only), `design_pull.py` (the designer's clone; a `git -C` call stays in the sandbox), `dialog_push.py` (Dev's
  thread files in that clone, to its main), `design_push.py push|merge <topic>` (Dev's design stage `dev/<topic>`
  in that clone: its pull request, merged once its checks passed), `design_release.py <tag>` (a design version's
  release into `apps/gantt/design-system`, each file checked against its SHA256SUMS),
  `worktree_done.py <name> [<commit>...]` (an agent's worktree, once all it changed is in `origin/main`) and
  `dev_migration_undo.py <version>` (the local development database only).
- **pnpm** in the sandbox installs only with its store named, per machine, in `.claude/settings.local.json` → `env`:
  `"pnpm_config_store_dir": "<home>/Library/pnpm/store"` (macOS; `~/.local/share/pnpm/store` on Linux).
- **Rules** in `.claude/rules/` load recursively, one with `paths:` only when matching files are touched; **skills** in
  `.claude/skills/` when their description fits. How a rule is written: `.claude/rules/agents/writing-rules.md`.
