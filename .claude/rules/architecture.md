---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Clean architecture, on both sides

This describes today's code, on the stack of `Docs/Stack.md`: TypeScript everywhere, Hono, Kysely, zod, PostgreSQL
(the local Supabase's).

Dependencies point inward only. The gates check it on every run; a red gate is fixed, never silenced.

## Connectors

Every outside service (a task tracker, a transcript source, an AI model or client, a calendar, a rates feed, an
error tracker, any service added later) is an adapter in `infrastructure/<service>/` behind a port in
`application/ports.ts` named by what it provides (`TaskSource`, `TranscriptSource`, `Assistant`, `ErrorReporter`),
never by the service. The adapter turns the service's answer into Vikha's types at once; nothing of the service's
shape (its fields, statuses, ids, paging) passes the port. A new service is a new adapter beside the others, chosen in
the workspace's settings. `domain/` and `application/` name no service: the stage `vendor-names` refuses the error
trackers' names (Sentry, Datadog...) outside `infrastructure/telemetry/`; `vikha/layer-names` refuses an
infrastructure word there and any service's name (Jira, Atlassian, Confluence, Google, NBU, ClickUp, Fireflies, Claude,
OpenAI...) as a word of a declared name, a member or a parameter, in both apps and `packages/domain`.

## Server (TypeScript, `apps/gantt/server/src/`)

`main.ts` → `commands.ts` → `wiring.ts` → `interface/` | `infrastructure/` → `application/` → `domain/`
(dependency-cruiser, fallow; the rules are the `server` list of `web/lint/depcruise.json`).

Every package's `.dependency-cruiser.cjs` extends dependency-cruiser's `recommended-strict` preset (no deprecated
core module or package, no orphan) and adds the shared `rules` of `web/lint/depcruise.json`: no import of a test
file (`not-to-spec`), no optional or peer dependency (`optional-deps-used`, `peer-deps-used`), and shipped code
imports no dev dependency but its types (`not-to-dev-dep`). On the server, reached from `main.ts`, a use case
(`no-unreached-use-case`), a domain module (`no-unreached-domain`) and an adapter (`no-unreached-adapter`) nothing
reaches are errors, and every adapter in `infrastructure/` reaches `application/ports.ts` (the `required` rule
`adapter-implements-a-port`; the helpers the adapters share are named in its `pathNot`). In every package each test file
reaches the package's own code (the `required` rule `test-runs-product-code`, `tests.md` → Strict, and true). The stages run with
`-T err-long`, so a failure says why; `server/test/architecture/depcruise.test.ts` plants one violation per rule.

- `domain/`: pure rules and types. No I/O, no clock, no environment, no npm package but `@vikha/domain`.
- `application/`: use cases and `ports.ts` (what is needed from outside, as interfaces). Every action of the page and
  of an agent is a use case here; the HTTP handler and the MCP tool both call it.
- `infrastructure/`: adapters behind the ports (PostgreSQL through Kysely, with migrations in `supabase/migrations/`;
  Jira, Confluence, the calendars, the NBU, files, telemetry).
- `interface/`: HTTP (Hono) and MCP (`/mcp`, the official SDK): parse, call a use case, answer. No rules here.
- `common/`: what infrastructure and interface share without depending on each other (JSON lines on stderr).
- `wiring.ts`: the composition root, the only place that reads the environment and wires adapters; `commands.ts`
  the commands (`serve`, `import-payments`, `authorize-calendar`, `agent-key`); `main.ts` hands the process to them.
- Data from outside is validated with zod at the boundary (`infrastructure/parse.ts`, `interface/bodies.ts`).
- Money is integer minor units (`Money` in `@vikha/domain`); a decimal string only in the database and on the wire.

## Shared domain (`packages/domain/`, `@vikha/domain`)

The plan's shapes and the money rules that the server and the page both speak: types and pure functions only, no
I/O, no npm package (its `.dependency-cruiser.cjs`). Both import it by name; the page bundles it.

## Surfaces and packages

A surface is what a person or an agent uses Vikha through: the page today, the MCP server next, later a native app
(iPhone, Android, Mac) or another web app, each in its own folder under `apps/`.

- **One server for every surface.** A surface calls the server and nothing else: never the database, never a
  connector. A rule, a right or a piece of history lives in the server's use cases and in `@vikha/domain`, so a new
  surface adds screens, not rules; the server sends each surface only what the person may see.
- **One shape on the wire.** A type the server sends or takes is defined once, in a package, and every surface
  imports it; a surface never redefines a plan, a person or `Money` locally.
- **Where code goes.** Code one surface needs stays in that app. Code a second surface needs moves to a package
  under `packages/` in the same change, and both import it; a copy between workspaces fails the duplication stages
  (below).
- **What a package may import.** A package of pure TypeScript (`@vikha/domain`) is open to every surface and the
  server. A package that needs the browser's DOM serves only web surfaces; one that needs React Native serves only
  native apps. A package never imports an app (`apps/*`) and never reads the environment, a key or a flag: they come
  from the app's composition root (`wiring.ts` on the server). Each package carries its own
  `.dependency-cruiser.cjs` that says this for it.
- **A native app** is built with Expo when it comes (its decision is recorded in `Docs/Stack.md` first). Expo works
  with pnpm's isolated `node_modules` from SDK 54 on, so the strict settings above stay; `nodeLinker: hoisted` only
  if a React Native library refuses them, with the reason recorded (Expo's monorepo guide, read 2026-12-16).

## Page (TypeScript, `apps/gantt/web/src/`)

`main.ts` → `presentation/` | `infrastructure/` → `application/` → `domain/` (dependency-cruiser, fallow).

- `domain/`: the plan and rules over the design system's types. `application/`: use cases and ports.
- `infrastructure/`: the server calls; answers arrive as `unknown` and are narrowed. The network only here.
- `presentation/`: mounts the design system's `GanttApp`; the DOM only here.
- TypeScript strict with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, no `any`; ESLint
  strictTypeChecked; Prettier over the TypeScript, JavaScript, JSON and Markdown we own (`.prettierrc.json`). The
  server and `packages/domain` use the same compiler options and ESLint rules (`packageConfig` in `web/lint/config.ts`).
- Comments are TSDoc blocks only, every export documented (`code-documentation.md`). The ESLint configuration is
  TypeScript in `web/lint/` (`config.ts` for the page, `docs.ts` shared with the plugin, `rules/` our own rules), apart
  from the page's layers; its tests are `test/lint/`, in the page's test run and its coverage floors.

## The plugin and the scripts

- `plugins/vikha-time`: `claude plugin validate`, then `tsc` with the same strict options against the Claude Code
  plugin API vendored in `vendor/claude-code.d.ts` (refresh it when Claude Code updates; the file says how), then
  ESLint with the page's type-checked and comment rules (`eslint.config.mjs` there, run by the page's ESLint).
- Every shell script passes shellcheck with every optional check on. A repository check with logic of its own
  (`scripts/checks/`) is typed and tested (`scripts/checks/tests`, at least 95% coverage, `.coveragerc`).

## Dependencies

- One catalog: Node versions only in `pnpm-workspace.yaml` → `catalog:`, Python (the repository checks' tools only) in
  the root `pyproject.toml` → `[tool.uv] constraint-dependencies`; manifests say `catalog:` or a bare name. `pnpm add` and `uv add` from the
  root; `scripts/checks/catalog.py` fails on anything else. No npm code runs in the page at run time.
- Exact versions, strict peers, isolated node_modules, strict engines. pnpm installs only versions at least a day old
  (its default cooldown), and a younger one stops the install (`minimumReleaseAgeStrict`) instead of being exempted.
- Every entry sits at its newest release; one held below says what holds it in `Docs/Stack.md` → Dependencies. A major
  moves on its own, as a task on the board.

## Duplication and dead code

- jscpd (exact, renamed, similar, semantic; code and tests), fallow (dead code, unused exports and dependencies,
  near clones, layers). Zero allowed. Shared code goes to `packages/` when two apps need it.
- Each jscpd stage first proves jscpd reads every file its config covers (`scripts/checks/jscpd_files.py`): a
  file it drops would otherwise pass as clean.

## Tests

- Tiers: the server's `test/unit` (pure, fakes for every port), `test/interface` (the HTTP server over fakes),
  `test/integration` (adapters against fakes or a throwaway `gantt_test_*` database on the local Supabase's
  PostgreSQL), `test/architecture`, `test/smoke`; the page: `test/unit`, `test/integration`.
- Every test asserts. Every file at least 90 % covered, every domain file 100 % (`apps/gantt/web/lint/coverage.json`,
  `tests.md` → Coverage); a change's own lines are mutated on every gate, the full mutation floors are in each
  `stryker.config.json` and only go up.
- Tests run in a random order (Vitest `sequence.shuffle`, `node --test --test-randomize`, pytest-randomly for the
  checks): none may depend on another's leftovers. A failure names its seed; repeat it with `--sequence.seed=<n>` /
  `--test-random-seed=<n>` / `--randomly-seed=<n>`.
