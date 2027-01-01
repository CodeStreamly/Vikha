---
paths:
  - 'CHANGELOG.md'
  - '**/CHANGELOG.md'
  - '.release-please-manifest.json'
  - 'release-please-config.json'
  - 'version.txt'
  - '**/package.json'
  - 'plugins/**/plugin.json'
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/.env.example'
  - 'apps/*/compose.yaml'
  - '.github/workflows/**'
  - 'deploy/**'
---

# Only release-please changes a version or the changelog

- `CHANGELOG.md` (both), `.release-please-manifest.json`, `version.txt`, `packages/domain/src/release.json` and every
  `version` field of a `package.json` or `plugin.json` are written only by release-please, from the commit messages.
  Never edit them by hand: describe the change in the commit message instead.
- **The version is born in the repository, the tag follows**: release-please's pull request writes the number into
  those files, and its merge makes the tag and the GitHub release from that commit. A tag is never made by hand.
- release-please keeps one release pull request open. A release happens when the agent merges it, once the work the
  owner asked for is pushed and its workflows are green: `.venv/bin/python scripts/checks/release_merge.py` (outside
  the sandbox, in that exact form) squash-merges release-please's pull request and no other, then waits for the
  release's workflow and removes the night branches it made needless; nothing merges it on a schedule.
- That command first starts the workflow `footprint` on the release's branch when this release's numbers (how light a
  copy is, for the README) are not on it, or are with no green measure behind them, or joins the measure already going.
  It merges only after a green run on the numbers' own commit or on the one under it: the measure, and beside it a copy
  of the last Stable taken to this version, which must lose no record (`scripts/checks/from_stable.sh`). A push to
  `main` meanwhile drops the numbers: the command is run again. By hand it is started only on another branch.
- It stops before all that while a newer Node of its line mends security (`architecture/dependencies.md`).
- release-please works as the GitHub App «Vikha releases» (installed on this repository only; its client ID in the
  variable `RELEASE_APP_CLIENT_ID`, its key in the secret `RELEASE_APP_PRIVATE_KEY`; `.github/workflows/release.yml`),
  so the release pull request's checks run with no person's approval (#363). Checks that wait for approval there mean
  the app's variable or key is gone: the owner makes a new key on the app's Credentials page.
- **A release is one task or two** (`workflow/finish-before-starting.md`): the agent merges it the day they are on `main`
  and green, and does not wait on GitHub's checks between tasks. One that changes the database goes at most once a day,
  since the owner saves the hosted copy's data by hand before it (`agents/installed-copy.md`).
