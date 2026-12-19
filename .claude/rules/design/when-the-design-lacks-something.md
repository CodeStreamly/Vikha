# What the design lacks is made first in Vikha-Design, by Dev, then taken here

- **Never drawn here, never a patch to the vendored bundle.** A screen, a part, a token or a text the page needs is
  made in the design repository (its clone `~/Projects/CodeStreamly/Vikha-Design`), released there as a version, and
  taken here whole (`design/take-every-new-version.md`). Nobody else is waited on.
- **Worked there by its rules**: its `CLAUDE.md`, `.claude/rules/`, `PROGRESS.md`, `project/backlog.json` and skill
  `vikha-design` are read before a change; every check runs locally before a push, since its CI minutes are billed.
- **Committed there in its style, not ours** (its `.claude/rules/commit-messages.md`; our Conventional Commits stay
  here). A stage's last commit also holds «What changed visually» and «Checks run locally»: its pull request's
  description is taken from it.
- **Sent through git**: a stage on `dev/<topic>`, committed in the clone inside the sandbox, then
  `.venv/bin/python scripts/checks/design_push.py push <topic>` (the branch and its pull request) and, once its
  checks passed, `... merge <topic>`. A version is a new top entry of its `CHANGELOG.md`; its workflow tags it.
- **Dialogs are a record only.** A page part that cannot wait for a version is assembled from the design system's
  existing parts and marked `@knownIssue design - ...` (`code-documentation/tags.md`).
