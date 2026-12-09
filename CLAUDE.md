@AGENTS.md

# Claude Code only

Everything above is for every agent. What only Claude Code adds:

- **Hooks** in `.claude/settings.json` run before tool calls and deny what breaks a rule, with the reason:
  - every Bash call: `scripts/checks/commit_gate.py` lets a `git commit` / `git push` through only for the tree
    of the last full green `bash scripts/quality.sh`;
  - `git commit`: `scripts/checks/commit_message.py` checks the message (Conventional Commits, the task as scope)
    and asks for `!` or a `BREAKING CHANGE:` footer when the change is breaking;
  - every Bash call: `scripts/checks/git_guard.py` refuses skipping git's hooks (`--no-verify`, `commit -n`,
    another `core.hooksPath`, `HUSKY=0`);
  - every Bash call: `scripts/checks/shell_guard.py` refuses a shell write to a protected file (the owner's
    approvals, the guard files, release-please's files), each path judged as the file it reaches;
  - Write and Edit: `scripts/checks/english.py` (no Cyrillic), `scripts/checks/version_guard.py` (the changelog
    and version fields belong to release-please; a migration git tracks is never edited),
    `scripts/checks/content_guard.py` (no new `any` / `Any` / ignore comment, no new swallowed error),
    `scripts/checks/config_guard.py` (a weakened gate is refused every time; only the owner can allow one, by
    hand, in `.claude/approved-weakenings.json`, which no agent writes: stop and ask him), `scripts/checks/weakened_tests.py` (no removed assertion, no skip; `@knownIssue`
    passes);
  - after Write and Edit: `scripts/checks/post_lint.py` lints the file and hands the findings back as context.
    The table of all of them: `Docs/Quality.md` → Hooks.
- **Rules** in `.claude/rules/` load by the `paths:` in their front matter when you touch matching files; the
  reading list above names the ones to read first.
