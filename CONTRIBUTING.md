# Contributing to Vikha

Thank you for wanting to help. Vikha is early; this file is how work is done here. Coding agents read
[`AGENTS.md`](AGENTS.md) too.

## Set up

```sh
bash scripts/setup.sh      # installs the Node and Python dependencies and the git hooks (.githooks/)
bash scripts/quality.sh    # every test and gate; must end with "0 failed"
```

Both take the official build of the Node release [`.node-version`](.node-version) names, and the gate runs on no other:
nodejs.org's own, as a version manager installs it (`nvm install "$(cat .node-version)"`: nvm does not read the file by
itself), never Homebrew's, which is built on another OpenSSL. The gate finds the one nvm keeps by itself when another is
first on the path.

Running the app itself: [`README.md`](README.md) → Quick start and [`apps/gantt/README.md`](apps/gantt/README.md).

## Picking work

CodeStreamly plans its own work in Vikha itself, as cards with a key `VH-<n>` that only the team sees
(`.claude/rules/workflow/tasks.md`). From outside the way in is an issue on GitHub: take one that is open and say there
that you do, or open a feature request first when what you want to build has none, since a task is cut only from an
agreed product decision or a design record.

## The rules that always hold

- **English only**, everywhere: code, comments, tests and their data, docs, task files, commit messages. The quality
  stage `english` fails on any Cyrillic.
- **Comments in TypeScript are TSDoc only**, by the rules in
  [`.claude/rules/code-documentation/`](.claude/rules/code-documentation/); the rest of `.claude/rules/` is how
  the code is built (architecture, tests, naming, types, database, security, versions).
- **The quality gate is green** before every commit: `bash scripts/quality.sh`, every stage (what is held and how to
  run one alone: [`Docs/Quality.md`](Docs/Quality.md)). A gate is never weakened to make a change pass: a floor only goes up,
  a finding is fixed, not silenced.
- **No real data.** No secrets, no money records, and no names of real companies, clients or people in anything git
  tracks: tests use invented ones (Acme, Nadia, Omar). No screenshots of a real workspace.
- **Nothing is deleted from the data**: migrations only add or move, forward only, with a way back; a migration
  already committed is never edited.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), with the task as scope:

```
feat(#19): the version in Settings
fix(#21): a payment without a date keeps its place
docs: contributing guide
chore: newer Prettier
```

Types: `feat` (a new capability; a minor release), `fix` and `perf` (a patch release), `refactor`, `test`, `docs`,
`build`, `ci`, `chore`, `style`, `revert` (no release). The subject starts in lower case and has no full stop; the
first line is at most 100 characters; a body, if any, after an empty line.

A `feat` or `perf` commit, and a `fix` with a number in its scope, ends with a footer line that names its issue:
`Refs #19`. The team's own commits name their card there, `VH-<n>`: you need none, and never make one up.

**Breaking changes.** A change is breaking when someone who hosts Vikha must do something by hand to upgrade: a new
required setting, a manual migration step, a migration that drops, renames or changes a type, a removed or changed
endpoint or MCP tool. Mark it with `!` and say what to do in a footer:

```
feat(#52)!: sign-in with Google

BREAKING CHANGE: set SUPABASE_AUTH_GOOGLE_CLIENT_ID before upgrading.
```

The same commit adds the steps a copy takes to `deploy/upgrades/<the version it ships in>.json`, each with its check,
its command, its verify and its undo (`.claude/rules/versioning/upgrade-files.md`); a breaking commit without one is
refused.

`scripts/checks/commit_message.py` checks all of this in git's `commit-msg` hook (installed by `scripts/setup.sh`)
and again in GitHub Actions on every push and pull request. Versions, the changelog and releases are made from these
messages by release-please; never edit a version or `CHANGELOG.md` by hand (`.claude/rules/versioning/`).

## Pull requests

One task per pull request, its id in the title (the title is a commit message too). Fill in the template: the task,
what changed, the gate green, the docs that changed with it. The owner reviews and merges.

## Contributor License Agreement

Before your first contribution is merged, you sign the [Contributor License Agreement](CLA.md): the CLA assistant
bot comments on your first pull request with a link, and you sign there with your GitHub account. It lets CodeStreamly offer Vikha under other licences too (a commercial licence, paid
features), which keeps the open-source project funded; you keep the rights to your own work.

The design system's build in `apps/gantt/design-system/` is not open to changes here: it comes unchanged from a
closed design repository under [a licence of its own](apps/gantt/design-system/LICENSE). A change to how Vikha looks
is an issue, not a pull request against that folder.

## Dependencies and checks

- Every version, Node and Python, is in one catalog: `catalog:` in `pnpm-workspace.yaml` and
  `[tool.uv] constraint-dependencies` in the root `pyproject.toml`; manifests name dependencies without versions, and
  `pnpm add` and `uv add` are run at the root. The release of Node itself is in [`.node-version`](.node-version).
- Checks: `bash scripts/quality.sh` runs every test and gate locally, before every push. GitHub starts by itself
  only what takes a minute or two (the commit-message check, release-please, the images); the tests and gates are
  not repeated there, so a pull request is gated on the maintainer's machine before it is merged.
- A team's own copy of Vikha runs from a release, not from this checkout: [`deploy/README.md`](deploy/README.md).

## Questions and problems

A bug or an idea: open an issue with its form. A vulnerability: never in public, see [`SECURITY.md`](SECURITY.md).
Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).
