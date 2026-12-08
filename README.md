# Vikha

A planning chart for a project manager: milestones, the work under them, each person's load, the problems and the
payments, over a team's Jira. A product of CodeStreamly; private repository `CodeStreamly/Vikha`.

| App                                  | What it is                             | Where it runs                                                       |
| ------------------------------------ | -------------------------------------- | ------------------------------------------------------------------- |
| [`apps/gantt`](apps/gantt/README.md) | The chart: a local server and its page | The PM's Mac only (OrbStack), `https://vikha.local`; never deployed |

| Package                               | What                                |
| ------------------------------------- | ----------------------------------- |
| `packages/common` (`vikhacommon`)     | HTTP retries, the time off calendar |
| `packages/test-tooling` (`vikhatest`) | fakes for the tests                 |

**Workspaces.** Nothing company-specific lives in the repository: the company is a workspace, given to the app by
`apps/gantt/.env` (git ignores it): which Atlassian site and Jira project, the team file, the time off calendar,
where its payments, secrets and backups are. Each workspace has its own database.

**History.** Started on 8 Dec 2026 from an earlier internal chart, without its git history.

## How the repository is laid out

```
apps/<app>/        one app: its code, pyproject.toml, tests and README
packages/<name>/   shared code (when two apps need the same thing)
pyproject.toml     the uv workspace: lists the apps and packages
uv.lock            every Python dependency, locked for all apps at once
package.json       the pnpm workspace (the Gantt page, the checks); pnpm-workspace.yaml holds the catalog, pnpm-lock.yaml locks it
```

- Python: one [uv](https://docs.astral.sh/uv/) workspace. `uv sync` at the root installs everything; run an
  app's commands from its folder.
- Node: one pnpm workspace; `pnpm install` at the root. Every version, Node and Python, is in one catalog: `catalog:` in `pnpm-workspace.yaml`, `[tool.uv] constraint-dependencies` in the root `pyproject.toml`; manifests name dependencies without versions.
- Checks: `pnpm run quality` (scripts/quality.sh) runs every test and gate locally, before every push. GitHub runs
  none on a push: one person works here, so CI minutes buy nothing.
- Deploy: none. The app runs on the PM's Mac only.

## Quality gates

One command runs them all, locally, before every push: `pnpm run quality` (each stage's log in `.quality-reports/`);
any finding fails it. The Gantt's database tests use `TEST_DATABASE_URL`, else the local Supabase's Postgres
(`supabase start --workdir apps/gantt`), each test in a throwaway database of its own there.

| Gate                        | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Run it yourself                                                                                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pytest, node --test         | every app's and package's tests, in tiers: `tests/unit` (pure logic, fakes for every port), `tests/integration` (adapters against a fake network, the jobs end to end in memory), `tests/architecture` (layers and repository rules), `tests/smoke` (the real config and every fixture load; the scripts run end to end); the page: `test/unit`, `test/integration`; the repository checks that carry logic (`scripts/checks/tests`). Always in a random order (pytest-randomly, `node --test --test-randomize`; the seed is printed, `--randomly-seed=<n>` / `--test-random-seed=<n>` repeats one), so a test that leans on another one fails                                                     | `uv run pytest` in the package's folder (or `scripts/checks`), one tier: `uv run pytest tests/unit --no-cov`; `pnpm --filter vikha-web test`, one tier: `pnpm --filter vikha-web run test:unit` |
| coverage                    | line and branch coverage of each Python package's code on every `pytest` run, against a floor in its `pyproject.toml` (`[tool.coverage.report] fail_under`): gantt 98.2, common 95.8, test tooling 100. The page and its lint rules (`src/`, `lint/`): lines, branches and functions on every `pnpm test` (98.8 / 100 / 97.3). Each floor is the measured value and only goes up                                                                                                                                                                                                                                                                                                                   | `uv run pytest`; `pnpm --filter vikha-web test`                                                                                                                                                 |
| mutation                    | mutants of the code must be caught by the tests: Python with mutmut (gantt 70.9%, common 77.0% killed, `[tool.vikha-mutation] floor`), the page with Stryker (63% floor as `thresholds.break` in `stryker.config.json`), its lint rules apart (95%, `stryker.lint.config.json`). Slow, so run before a merge, not on every push; floors only go up                                                                                                                                                                                                                                                                                                                                                 | `uv run mutmut run && uv run python ../../scripts/checks/mutation.py` in the package's folder; `pnpm --filter vikha-web run mutation`                                                           |
| every test asserts          | a test function with no `assert`, no `pytest.raises` and no `assert*`/`expect*` helper fails the run: it would stay green however wrong the code is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `uv run python scripts/checks/assertions.py`                                                                                                                                                    |
| Unicode                     | no bidirectional controls or zero-width characters in any file git tracks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `uv run python scripts/checks/unicode.py`                                                                                                                                                       |
| English only                | no Cyrillic in any file git tracks, except the design system's drop; the same check runs as a hook on Write and Edit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `uv run python scripts/checks/english.py`                                                                                                                                                       |
| import-linter               | Python layers of clean architecture: the Gantt server `main → interface \| infrastructure → application → domain`, no I/O in the inner layers, no app importing another                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `PYTHONPATH=apps/gantt:packages/common/src uv run lint-imports`                                                                                                                                 |
| one catalog                 | every dependency version once: Node in `pnpm-workspace.yaml` `catalog:`, Python in the root `[tool.uv] constraint-dependencies`; a version anywhere else, a dependency with no version in the catalog, or a catalog entry nothing uses fails                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `uv run python scripts/checks/catalog.py`                                                                                                                                                       |
| Ruff, every rule            | Python style and bug patterns; the few exceptions are named with their reason in `pyproject.toml` or on the line (`# noqa: <rule> - why`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `uv run ruff check apps packages`                                                                                                                                                               |
| formatting                  | Python by `ruff format` (Black's style at the 120 columns of Ruff, `[tool.ruff.format]`), the TypeScript, JavaScript, JSON and Markdown we own by Prettier (`.prettierrc.json`; `.prettierignore` leaves out only what is vendored, generated or locked: the design system, the plugin's vendored types, the jscpd baselines, the lock file); any file either would change fails                                                                                                                                                                                                                                                                                                                   | `uv run ruff format apps packages scripts` (`--check` to only look); `pnpm run format:write` (`pnpm run format` to only look)                                                                   |
| shellcheck                  | every shell script git tracks or would add, every optional check on (`--enable=all`), no file left out; a finding is fixed or silenced on its line with the reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `bash scripts/checks/lint_shell.sh`                                                                                                                                                             |
| the plugin                  | `claude plugin validate plugins/vikha-time` (the manifest, the hooks module as Claude Code will read it), then `tsc` over `hooks/register.ts` with the page's strict options against the Claude Code plugin API vendored in `plugins/vikha-time/vendor/claude-code.d.ts` (validate reports a type error and still passes, hence tsc), then ESLint over it with the page's type-checked and comment rules (`plugins/vikha-time/eslint.config.mjs`)                                                                                                                                                                                                                                                  | `bash scripts/quality.sh plugin`                                                                                                                                                                |
| TypeScript strict, no `any` | the Gantt page: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and the rest; answers from the server arrive as `unknown` and are narrowed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm --filter vikha-web run typecheck`                                                                                                                                                         |
| ESLint                      | `strictTypeChecked` + `stylisticTypeChecked` (no `any`, no unsafe assignment, call, member access, return or argument); the page draws nothing of its own (only the design system's GanttApp), the DOM only in `presentation/`, the network only in `infrastructure/`                                                                                                                                                                                                                                                                                                                                                                                                                              | `pnpm --filter vikha-web run lint`                                                                                                                                                              |
| TSDoc and comments          | `.claude/rules/code-documentation.md`, held by ESLint in the page, its tests, its lint code and the plugin: the only comment is a TSDoc block (no `//`, no plain `/* */`, no `eslint-disable`, no unfinished-work markers, no tracker keys); every export documented; the summary one sentence, the rest under `@remarks`; tags only `@remarks`, `@throws`, `@see`, `{@link}` and ours (`@knownIssue`, `@invariant`, `@security`, `@perf`; `apps/gantt/web/tsdoc.json`), never `@param` or `@returns`. Tests: one header block per file, no comment inside a test, every test asserts a stated (not recomputed) value. Our own rules are `apps/gantt/web/lint/rules/`, each tested in `test/lint/` | `pnpm --filter vikha-web run lint`; `pnpm --filter vikha-web run lint:plugin`                                                                                                                   |
| dependency-cruiser          | the page's layers `main → presentation \| infrastructure → application → domain`, no cycles, no orphans, no npm code at run time, every npm import declared, no Node core in the page, shipped code never importing a test; the tests are cruised too (a unit test of a layer reaches only what that layer may)                                                                                                                                                                                                                                                                                                                                                                                    | `pnpm --filter vikha-web run depcruise`                                                                                                                                                         |
| fallow                      | dead code, unused exports and dependencies, duplication (semantic mode, near-miss clones, 40 tokens) and the same layers, in the page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `pnpm run fallow`                                                                                                                                                                               |
| duplicates in the code      | jscpd over every app, package and script, tests left out: exact copies and copies with renamed names (`ignoreIdentifiers: consistent`, annotations ignored, import lines ignored), 40 tokens and 5 lines and up; zero allowed                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm run dup:code`                                                                                                                                                                             |
| similar functions           | jscpd `--similarity` (Type-3: syntax trees alike at 0.8 and up); zero allowed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm run dup:similar`                                                                                                                                                                          |
| duplicates in the tests     | jscpd over the test folders with the same rules (`.jscpd.tests.json`); zero allowed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `pnpm run dup:tests`                                                                                                                                                                            |
| semantic duplicates         | jscpd `--semantic` (Type-4: functions that do the same thing written differently, compared by an embedding model); only where the model is downloaded (once, 548 MB). Every pair found is reviewed: a real copy is removed, a pair that only looks alike goes into the baseline (`.jscpd-semantic-code.json`, `.jscpd-semantic-tests.json`) with its verdict below; any new pair fails                                                                                                                                                                                                                                                                                                             | `pnpm run dup:semantic` (after `pnpm exec jscpd --semantic-download`)                                                                                                                           |
| every file scanned          | before each duplicate stage, `scripts/checks/jscpd_files.py` runs jscpd again with the same config down to one token and compares the files it analyzed, per format, with the files the config covers (git's list, the config's paths, formats and ignore globs): jscpd drops a file it cannot take (over 1 MB, say) without a word, and a clean scan would hide it                                                                                                                                                                                                                                                                                                                                | `uv run python scripts/checks/jscpd_files.py .jscpd.code.json`                                                                                                                                  |

All of it at once: `./scripts/quality.sh` (every stage to the end, then one summary).

**The commit gate.** A run of every stage (no stage named, no `--node`) that ends all green writes the working tree's fingerprint to `.quality-reports/green`: the git tree object of every file as it is, changes staged or not and new files git does not ignore (`scripts/checks/commit_gate.py`; the tree is taken when the run starts, and nothing is written if a file changed meanwhile). `.claude/settings.json` runs the same script before every Bash command of an agent: a `git commit` goes through only while the working tree is still that tree, a `git push` only when HEAD's tree is (or when a `git commit` before it in the same command passed). Anything changed after the green run means running it again. It cannot see a partial commit (the command's own `git add` has not run when it looks); commit everything the run checked.

## Rules

- No secrets in the repository: they live on the PM's Mac, in the folders `.env` names.
- No client money in the repository: amounts, invoices and payments never go into a tracked file
  (`apps/gantt/tests/test_repository.py` checks it in every quality run).
- No company's names in the repository: no client, person or company of a workspace in code, tests, docs or commit
  messages. Tests use invented ones (Acme, Nadia, Omar). `scripts/quality.sh public-ready` checks it (below).

## Roadmap

The stack is decided: `Docs/Stack.md` (TypeScript everywhere, Hono, Supabase, MCP 2026-07-28). VK-15 (local
Supabase) and VK-16 (the TypeScript stack) come first.

The repository is private. It is built so that one day it can be opened as an open-source app that anyone deploys
for their own team, choosing where its database lives. The order (the owner's decision of 8 Dec 2026):

1. **Workspaces and settings.** `.env` keeps only what the app needs before it can open its database: where the
   database is (Supabase: local through the Supabase CLI, or a Supabase project; for self-hosting, a self-hosted
   Supabase or any PostgreSQL), the key that encrypts secrets in the database (generated on first start and kept with the data), the port
   and the public address. Everything else belongs to a workspace and is set on its settings screen, first by a
   first-run wizard: create a workspace, connect a task source, pick the project, map its fields, pick the people,
   optionally a time off calendar and a priorities page. Tokens are kept encrypted. A Jira's fields are offered from
   its own list («which field is your project?»), so nobody types `customfield_10044` (today hardcoded with
   `customfield_10015` in `gantt/domain/plan.py`). A value set in the environment still overrides the screen, for
   automated deployments. The first workspace's settings are moved from today's `.env` without retyping.
2. **Sign-in, workspaces per person, flexible access.** Needed as soon as anyone but the owner opens Vikha.
   A person signs in once and may belong to several workspaces: their own (they made it, they are its owner) and
   others' they were invited to (someone else owns those). The owner sees and changes everything. Access is not a
   fixed role: a role (e.g. developer, PM, client) is only a starting template of permissions, and each person's
   permissions can then be changed one by one: per area (tasks, the chart, load, time off, money: payments, P&L,
   rates, budgets; people; settings) and per project (all or chosen ones), with view or edit. Two developers may see
   different things. The **server** sends only what a person may see: hiding a tab is not enough. Invitations are
   links first (no mail server needed), e-mail optional.
3. **Vikha's own tasks.** A board where tasks are created and moved in Vikha itself (first for the owner alone, then
   for a team). A small team can live in Vikha without any tracker; a team can also mix both and move off a tracker
   step by step: read it, move the team, switch the connector off.
   3a. **Task spaces.** Besides the shared project tasks, anyone adds their own space to the side menu; a space has
   members (one for a personal space, several for a shared one such as Finance) and nobody else sees it, the workspace
   owner included: not in counts, search, history, notifications or exports. Links from a space to project tasks are
   seen only by its members. A space can be handed over and handed back. The PM's task list moves here first.
   3b. **Meetings.** Text transcripts (speaker and time per line; Fireflies first, no audio), linked to one or several
   projects, recurring ones as a series; seen by who added them and the participants. An AI with the workspace's own
   key proposes decisions, action items, risks and questions, each linked to its line; a person confirms each one.
   3c. **Team, like an HR system.** Shared fields, closed fields (rate, contract: money right; the person sees their
   own), and notes on a person seen only by their author.
   3d. **Recurring tasks** like Google Calendar; missed repeats do not pile up.
4. **The team gets access**, and with it the decision where Vikha runs: the owner's machine, a company server, or
   Vercel with Supabase.
   **Vikha keeps its own list of people.** It is a separate product from any bot or tool of a company: it never reads
   another project's config. Today the team file is its own `config.toml` (the folder `VIKHA_TEAM` in `.env`); with
   workspaces it moves into the workspace's settings.

**Project knowledge.** Vikha keeps its own knowledge per project: decisions, open questions, risks, agreements,
people and contacts, notes, each with its source (a document, a meeting, a message), when it was taken and who
brought it in. It connects to nobody's knowledge system: an agent reads whatever source is needed and brings the
facts in through the MCP tools (VK-13), checking for an existing record first. Confirmed meeting proposals land
there too. The project page shows it beside the chart and the tasks. A presales funnel (deals by stage, a won deal
becoming a project) may come later.

5. **Connectors.** A task source is a connector behind one port: Jira first (read-only today), then Linear, GitHub
   Issues and others; the calendar the same way.
6. **Open source.** See «Going public».

## Going public

Not now: the decision is the owner's. Ready means the switch on GitHub is the last step.

1. `VIKHA_PRIVATE_WORDS=<file> bash scripts/quality.sh public-ready` passes: no word from the private list (kept
   outside the repository: names of the companies, clients and people of the workspaces) and no secret, in the files
   **or in any commit**. Today it fails on the design system, which still calls itself after the first workspace
   (asked of the designer on 8 Dec 2026), and on the first commits.
2. The history is not cleaned commit by commit: the public repository starts as **one fresh commit** of the tree that
   passed step 1 (a new orphan branch force-pushed as `main`, or a new repository), so no old commit is published.
3. The licence is **AGPL-3.0** (the owner's decision, 8 Dec 2026: Vikha is meant to earn through paid hosting). Anyone
   may run and change it for free; whoever runs a changed Vikha as a service for others must publish their changes,
   so nobody builds a closed paid hosting on this code. `LICENSE` is added with the AGPL-3.0 text; the design
   system's files go under the same one.
   - **A contributor licence agreement (CLA)** from the first outside contribution (a CLA bot on GitHub): each
     contributor grants CodeStreamly the right to use their code under other licences too, so a commercial licence
     and paid features stay possible. It cannot be added for code already taken without it.
   - **The name «Vikha» is a trademark** to register before the paid hosting starts: the licence covers the code,
     not the name.
   - How it earns: the hosted Vikha (sign up, pay, nothing to install); paid features for large teams (open core:
     SSO, audit log, advanced rights, support); a commercial licence for companies whose rules forbid AGPL.
4. The README is written for a stranger: what Vikha is, a screenshot, `docker compose up`, the first-run wizard,
   where the database lives, how to report a problem (`SECURITY.md` for vulnerabilities).
5. Only then: GitHub → Settings → Change visibility → Public.

## Reviewed semantic pairs (the baselines)

jscpd's Type-4 scan compares functions by meaning, so it also finds code that only works on the same subject.
Each pair below was read (3 Dec 2026, the Gantt's pairs on 4 Dec) and is not a copy; the real copies it found were
removed (the reading of an issue's basics is `vikhacommon.jira.basics`, the fake network answer is `vikhatest.http.response`, the paging of worklogs is
`vikhacommon.jira.all_worklogs`, the page's fake server is `fakeServer` in its test fixtures). The aim is an empty
baseline: a pair leaves it when the code it names changes.

| Pair                                                                                                              | Why it stays                                                             |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `gantt/application/money.py` save / `gantt/interface/http.py` the payment handler                                 | the use case / the HTTP answer it gives (status codes)                   |
| `gantt/application/money.py` _uah / `gantt/infrastructure/nbu.py` uah                                             | the cache in front of the NBU / the NBU itself                           |
| `gantt/domain/plan.py` build_plan / `web/src/domain/plan.ts` prepare                                              | the server builds the plan; the page indexes it                          |
| `gantt/infrastructure/database.py` settings / `web/src/presentation/ganttPage.ts` appProps                        | the stored document / the props the page draws with                      |
| `gantt/interface/http.py` handlers / `web/src` httpSettings, payments, loadPlan                                   | each server endpoint and the page's call to it: two ends of one contract |
| tests: gantt `test_database.py` an undated payment / `test_payments.py` the same case                             | kept by the database / listed apart by the domain                        |
| tests: gantt `test_http.py`, `test_money.py`, `test_database.py` / the page's `http*.test.ts`, `loadPlan.test.ts` | the server's answer / the page reading it                                |
| tests: `loadPlan.test.ts` refresh / `ganttPage.test.ts` ready                                                     | the use case / the props it ends in                                      |
| tests: `web/test/fixtures.ts` / common `test_http.py`                                                             | page fixtures / retry answers                                            |

## Plugins

`plugins/vikha-time`: a Claude Code plugin that records the time a person works with the agent, per task (VK-12).
It runs inside Claude Code, not in the app: checked with `claude plugin validate plugins/vikha-time`, and fallow
leaves it out (`.fallowrc.json`).
