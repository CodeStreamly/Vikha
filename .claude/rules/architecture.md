---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Clean architecture, on both sides

This describes today's code. The decided target stack is `Docs/Stack.md` (TypeScript everywhere, Hono, Supabase);
VK-15 and VK-16 move the code there, keeping these layers.

Dependencies point inward only. The gates check it on every run; a red gate is fixed, never silenced.

## Server (Python, `apps/gantt/gantt/`)

`main.py` → `interface/` | `infrastructure/` → `application/` → `domain/` (import-linter).

- `domain/`: pure rules and types. No I/O, no clock, no environment, no framework.
- `application/`: use cases and `ports.py` (what is needed from outside, as Protocols). Every action of the page and
  of an agent is a use case here; the HTTP handler and the MCP tool both call it.
- `infrastructure/`: adapters behind the ports (PostgreSQL, today the local Supabase's, with migrations in
  `migrations/`; Jira, the NBU, files).
- `interface/`: HTTP (and later MCP): parse, call a use case, answer. No rules here.
- `main.py`: the composition root, the only place that reads the environment and wires adapters.
- Data from outside is validated with pydantic `TypeAdapter`; mypy strict, no `Any`; Ruff with every rule;
  `ruff format` (any file it would change fails the gate).

## Page (TypeScript, `apps/gantt/web/src/`)

`main.ts` → `presentation/` | `infrastructure/` → `application/` → `domain/` (dependency-cruiser, fallow).

- `domain/`: the plan and rules over the design system's types. `application/`: use cases and ports.
- `infrastructure/`: the server calls; answers arrive as `unknown` and are narrowed. The network only here.
- `presentation/`: mounts the design system's `GanttApp`; the DOM only here.
- TypeScript strict with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, no `any`; ESLint
  strictTypeChecked; Prettier over the TypeScript, JavaScript, JSON and Markdown we own (`.prettierrc.json`).
- Comments are TSDoc blocks only, every export documented (`code-documentation.md`). The ESLint configuration is
  TypeScript in `web/lint/` (`config.ts` for the page, `docs.ts` shared with the plugin, `rules/` our own rules), apart
  from the page's layers; its tests are `test/lint/`, in the page's test run and its coverage floors.

## The plugin and the scripts

- `plugins/vikha-time`: `claude plugin validate`, then `tsc` with the same strict options against the Claude Code
  plugin API vendored in `vendor/claude-code.d.ts` (refresh it when Claude Code updates; the file says how), then
  ESLint with the page's type-checked and comment rules (`eslint.config.mjs` there, run by the page's ESLint).
- Every shell script passes shellcheck with every optional check on. A repository check with logic of its own
  (`scripts/checks/`) is typed and tested (`scripts/checks/tests`, 100% coverage, `.coveragerc`).

## Dependencies

- One catalog: Node versions only in `pnpm-workspace.yaml` → `catalog:`, Python only in the root `pyproject.toml` →
  `[tool.uv] constraint-dependencies`; manifests say `catalog:` or a bare name. `pnpm add` and `uv add` from the
  root; `scripts/checks/catalog.py` fails on anything else. No npm code runs in the page at run time.
- Exact versions, strict peers, isolated node_modules; pnpm installs only versions old enough (its default).

## Duplication and dead code

- jscpd (exact, renamed, similar, semantic; code and tests), fallow (dead code, unused exports and dependencies,
  near clones, layers). Zero allowed. Shared code goes to `packages/` when two apps need it.
- Each jscpd stage first proves jscpd reads every file its config covers (`scripts/checks/jscpd_files.py`): a
  file it drops would otherwise pass as clean.

## Tests

- Tiers: `tests/unit` (pure, fakes for every port), `tests/integration` (adapters against fakes or a throwaway
  database on the local Supabase's Postgres), `tests/architecture`, `tests/smoke`; the page: `test/unit`, `test/integration`.
- Every test asserts. Coverage and mutation floors are in the config and only go up.
- Tests run in a random order (pytest-randomly, `node --test --test-randomize`): none may depend on another's
  leftovers. A failure names its seed; repeat it with `--randomly-seed=<n>` / `--test-random-seed=<n>`.
