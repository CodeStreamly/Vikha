@AGENTS.md

# Claude Code only

Everything above is for every agent. What only Claude Code adds:

- **Hooks** are wired in `.claude/settings.json`, four of them: `database_guard.py` (no write to the production
  database, Bash and the Supabase tools), `history_guard.py` (no rewritten git history), `commit_gate.py` (a commit
  only after a green quality run), and the worktree scripts. Changing the settings asks the owner (`permissions.ask`).
- **Rules** in `.claude/rules/` load by the `paths:` in their front matter when you touch matching files; the
  reading list above names the ones to read first.
