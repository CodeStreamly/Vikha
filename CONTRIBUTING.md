# Contributing to Vikha

Thank you for wanting to help. Vikha is early and its repository is not public yet; this file is how work is done
here today, and how it will be done with outside contributors. Coding agents read [`AGENTS.md`](AGENTS.md) too.

## Set up

```sh
bash scripts/setup.sh      # installs the Node and Python dependencies and the git hooks (.githooks/)
bash scripts/quality.sh    # every test and gate; must end with "0 failed"
```

Running the app itself: [`README.md`](README.md) → Quick start and [`apps/gantt/README.md`](apps/gantt/README.md).

## Picking work

Work comes from the issues on the project board (CodeStreamly project 1); `Docs/Tasks/` (`.claude/rules/workflow/tasks.md`)
holds a read-only copy of it that git does not keep. Take the lowest-numbered issue in `Backlog/` whose
`needs` are all in `Done/`, unless one is agreed with you. A task is cut only from an agreed product decision or a
design record: if what you want to build has no issue, open a feature request first. A task changes only on GitHub;
the copy is pulled again with `.venv/bin/python scripts/checks/tasks_pull.py`.

## The rules that always hold

- **English only**, everywhere: code, comments, tests and their data, docs, task files, commit messages. The quality
  stage `english` fails on any Cyrillic.
- **Comments in TypeScript are TSDoc only**, by the rules in
  [`.claude/rules/code-documentation/`](.claude/rules/code-documentation/); the rest of `.claude/rules/` is how
  the code is built (architecture, tests, naming, types, database, security, versions).
- **The quality gate is green** before every commit: `bash scripts/quality.sh`, every stage (each one and how to run it
  alone: [`Docs/Quality.md`](Docs/Quality.md)). A gate is never weakened to make a change pass: a floor only goes up,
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

## How the repository is laid out

```
apps/<app>/        one app: its code, pyproject.toml, tests and README
packages/<name>/   shared code (when two apps need the same thing)
plugins/<name>/    plugins for agents (plugins/vikha-time)
Docs/              the stack, the quality gates, the direction, going public, the tasks
scripts/           quality.sh, setup.sh and the repository checks (scripts/checks/, each one tested)
pyproject.toml     the uv workspace: lists the apps and packages
uv.lock            every Python dependency, locked for all apps at once
package.json       the pnpm workspace (the Gantt page, the checks); pnpm-workspace.yaml holds the catalog, pnpm-lock.yaml locks it
```

- Python: one [uv](https://docs.astral.sh/uv/) workspace. `uv sync --all-packages --all-groups` at the root installs everything; run an
  app's commands from its folder.
- Node: one pnpm workspace; `pnpm install` at the root. Every version, Node and Python, is in one catalog: `catalog:`
  in `pnpm-workspace.yaml`, `[tool.uv] constraint-dependencies` in the root `pyproject.toml`; manifests name
  dependencies without versions.
- Checks: `bash scripts/quality.sh` runs every test and gate locally, before every push. GitHub starts by itself
  only what takes a minute or two (the commit-message check, release-please, the images); the tests and gates are
  not repeated there, so a pull request is gated on the maintainer's machine before it is merged.
- Deploy: none yet. The app runs on its host's own machine.

## Questions and problems

A bug or an idea: open an issue with its form. A vulnerability: never in public, see [`SECURITY.md`](SECURITY.md).
Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).
