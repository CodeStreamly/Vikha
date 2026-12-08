@AGENTS.md

# Claude Code only

Everything above is for every agent. What only Claude Code adds:

- **Hooks** in `.claude/settings.json` run before tool calls and deny what breaks a rule, with the reason:
  - every Bash call: `scripts/checks/commit_gate.py` lets a `git commit` / `git push` through only for the tree
    of the last full green `bash scripts/quality.sh`;
  - `git commit`: `scripts/checks/commit_message.py` checks the message (Conventional Commits, the task as scope)
    and asks for `!` or a `BREAKING CHANGE:` footer when the change is breaking;
  - Write and Edit: `scripts/checks/english.py` (no Cyrillic), `scripts/checks/version_guard.py` (the changelog
    and version fields belong to release-please; a migration git tracks is never edited).
- **Rules** in `.claude/rules/` load by the `paths:` in their front matter when you touch matching files; the
  reading list above names the ones to read first.
