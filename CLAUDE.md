@AGENTS.md

# Claude Code only

- **Hooks** (`.claude/settings.json`; changing it asks the owner): `database_guard.py` (no write to the production
  database, Bash and the Supabase tools), `history_guard.py` (no rewritten git history), `commit_gate.py` (a commit
  only after a green quality run), `migration_docs_guard.py` (a migration or its rollback only after this agent asked
  Context7 how, within the hour), `sandbox_exit_guard.py` (a command that leaves the sandbox runs only from the main
  copy's root), the worktree scripts, and the session hooks: `session_handover.py` (a new or cleared session reads
  the owner's last words and the open items of the last session; a compacted one, his words kept before it),
  `compact_keep.py` (before a compaction, his last words and git's state are saved word for word in
  `.claude/state/`) and `session_facts.py` (every session starts with the branch, HEAD and changes read now).
- **Sandbox** (strict): a Bash command cannot write the green records, a guard file (`scripts/checks/guarded.py` →
  `GUARDS`; changed with the Edit tool), `.venv` or `.git/config`, and cannot reach GitHub. The gate runs
  exactly as `bash scripts/quality.sh` (no `cd`, no pipe): the only form that runs outside the sandbox and can record
  a green run. A push runs only from the main copy. Unfinished work goes to GitHub each evening, on branches
  `night/<date>/<name>`, by `.venv/bin/python scripts/checks/night_push.py`. The other commands that run outside the
  sandbox are `sandbox.excludedCommands` in `.claude/settings.json`, each alone in its call, in exactly that form;
  each script there says in its docstring what it may touch.
- **pnpm** in the sandbox installs only with its store named, per machine, in `.claude/settings.local.json` → `env`:
  `"pnpm_config_store_dir": "<home>/Library/pnpm/store"` (macOS; `~/.local/share/pnpm/store` on Linux).
- **Rules** in `.claude/rules/` load recursively, one with `paths:` only when matching files are touched, and only a
  rule without `paths:` is read again after a compaction; **skills** in `.claude/skills/` when their description
  fits. How a rule is written: `.claude/rules/agents/writing-rules.md`.

# Compact instructions

Keep the open items of the task list with their issue numbers, the files changed and not committed, the last gate's
result (green, or the red stages), the running background commands and agents, and every decision of the owner in
his own words, never retold.
