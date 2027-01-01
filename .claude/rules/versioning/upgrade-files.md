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

# A breaking release carries its upgrade file

What a copy must do for a breaking release is written once, for agents and for `deploy/upgrade.sh`, in
`deploy/upgrades/<the version it ships in>.json`; the footer only names it. The shape is
`scripts/checks/upgrade_files.py`, its checks `scripts/checks/upgrade_check.py` (run in the release workflow); in
short: `version`, `breaking`, `min_from` (the oldest version that may upgrade to it at once, or `null`), `stop` (every
copy installs it on its way), `summary`, `steps` (each `id`, `runs` `sql` or `shell`, `what`, `applies_if`, `do`,
`verify`, `undo`), `replace` (the bundle's files and the updater), `post_checks` and `rollback`; `answers` only when the
release changes on purpose what Vikha answers about a record already kept: the places `scripts/checks/from_stable.sh`
lets differ. JSON, not YAML: no YAML parser is in the checks' catalog or on a copy's machine.

- **Never assume the previous version.** A step is chosen by the copy's version (the plan,
  `apps/gantt/server/src/interface/upgradePlan.ts`) and then runs only where its `applies_if` holds on the copy, so a
  copy from any older version gets only what it lacks: a check reads, never writes (`sql` checks run in a read-only
  transaction and hold when they print `t`; `shell` checks hold on exit 0).
- **Check first.** Every step has its `applies_if` and its `verify`; the release's `post_checks` run once the new
  version answers. A step is safe to run twice.
- **One action per step**, in the imperative (`Rename the recorded migration ...`), its `do` the exact command or
  statement, never a description of one; its `undo` the exact way back.
- A step's commands hold no `"`, `$`, backquote or line break: the notes quote them whole.
- The release joins the files into `upgrade-manifest.json` (`scripts/bundle.sh`), attaches it with the bundle, and
  opens its notes with an «Upgrade» section written from them (`scripts/checks/upgrade_notes.py`), never from the
  commit footers. `deploy/llms.txt` points an agent at them.
