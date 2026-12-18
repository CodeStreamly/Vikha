# Commit messages follow Conventional Commits with the task as scope

- `<type>(<scope>)!: <subject>` in English: `feat(#52): the tasks come from the board`, `docs: ...`. The scope is the
  task's issue, else one lowercase word or none; the subject in lower case, no full stop, the first line at most 100.
- `feat` makes a minor release, `fix` and `perf` a patch; `refactor`, `test`, `docs`, `build`, `ci`, `chore`, `style`,
  `revert` none. A `feat`, `fix` or `perf` commit names its issue in a footer: `Refs #<n>`, the last one `Closes #<n>`.
- A breaking change (a self-hoster must act) carries `!`, a footer `BREAKING CHANGE: <what to do>` and its upgrade
  file (`versioning/upgrade-files.md`).
- `scripts/checks/commit_message.py` checks every message (git's `commit-msg` hook, the agent's hook, GitHub Actions)
  and denies with the exact shape to write.
