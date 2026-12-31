# Commit messages follow Conventional Commits with the task as scope

- `<type>(<scope>)!: <subject>` in English, the scope the task's card (`feat(VH-52): tasks from Vikha`), else one
  lowercase word or none. `feat` makes a minor release, `fix` and `perf` a patch, the other types none; a `feat` or
  `perf` commit, and a `fix` of a card (`fix(VH-52)`), names it in a footer: `Refs VH-<n>`, the last `Closes VH-<n>`,
  before any `BREAKING CHANGE`. A defect fixed on the spot has none (`agents/defects.md`).
- A breaking change (a self-hoster must act) carries `!`, a footer `BREAKING CHANGE: <what to do>` and its upgrade
  file (`versioning/upgrade-files.md`).
- `scripts/checks/commit_message.py` checks every message and denies with the exact shape to write
  (`bash scripts/setup.sh` installs it as git's `commit-msg` hook).
