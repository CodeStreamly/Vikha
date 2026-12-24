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

- `CHANGELOG.md` (both), `.release-please-manifest.json`, `version.txt` and every `version` field of a
  `package.json` or `plugin.json` are written only by release-please, from the commit messages. Never edit them by
  hand: describe the change in the commit message instead.
- release-please keeps one release pull request open. A release happens when the agent merges it, once the work the
  owner asked for is pushed and its workflows are green: `.venv/bin/python scripts/checks/release_merge.py` (outside
  the sandbox, in that exact form) squash-merges release-please's pull request and no other; nothing merges it on a
  schedule.
- The release's pull request is ready once the workflow `footprint`, started by hand on its branch as the last step
  (Actions → footprint → Run workflow), has put this release's numbers on it (how light a copy is, for the README)
  and its checks are green on that commit; a push to `main` after it drops them, and the measure is started again.
- release-please works as the GitHub App «Vikha releases» (installed on this repository only; its client ID in the
  variable `RELEASE_APP_CLIENT_ID`, its key in the secret `RELEASE_APP_PRIVATE_KEY`; `.github/workflows/release.yml`),
  so the release pull request's checks run with no person's approval (#363). Checks that wait for approval there mean
  the app's variable or key is gone: the owner makes a new key on the app's Credentials page.
- **One release per batch, not per task.** `main` is the staging line: each task lands there after its green run and
  no copy sees it; the release pull request gathers them. The agent merges it once the batch of tasks the owner named
  is done (or he asks for a release), and does not wait on GitHub's checks between tasks.
