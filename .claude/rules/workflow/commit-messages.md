# Commit messages follow Conventional Commits with the task as scope

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), in English, the task as scope:

- `<type>(<scope>)!: <subject>`: `feat(#52): the tasks come from the board`, `fix(#21): ...`, `docs: ...`,
  `chore: ...`. The scope is the task's issue (`#<n>`) when there is a task, else one lowercase word or none
  (`VK-<n>` in older commits was the task's id while tasks lived in files).
- Types: `feat` (a new capability: minor release), `fix`, `perf` (patch release), `refactor`, `test`, `docs`,
  `build`, `ci`, `chore`, `style`, `revert` (no release).
- The subject in lower case, no full stop; the first line at most 100 characters; a body after an empty line.
- A breaking change (a self-hoster must act: a new required setting, a manual or destructive migration, a removed
  route or MCP tool): `!` before the colon, a footer `BREAKING CHANGE: <what to do>`, and the steps in its upgrade
  file `deploy/upgrades/<version>.json` (`versioning/upgrade-files.md`).
- A `feat`, `fix` or `perf` commit names its issue on the GitHub board in a footer line: `Refs #<n>` while the work
  goes on, `Closes #<n>` on the last commit of the issue (`Fixes #<n>` and `Resolves #<n>` also pass); the
  `commits` workflow closes the issue when that commit reaches `main`. Other types and a pull request's title need none.
- Checked by `scripts/checks/commit_message.py`, three times: git's `commit-msg` hook (`.githooks/`, set up by
  `bash scripts/setup.sh`, so a person's commit is checked too), the agent's PreToolUse hook on `git commit`
  (`.claude/settings.json`), and GitHub Actions on every push and pull request (`.github/workflows/commits.yml`),
  because a local hook can be skipped. The hooks deny with the exact shape to write.
- release-please turns these messages into the next version and the changelog (`versioning/`).
