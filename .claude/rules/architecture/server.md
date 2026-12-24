---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# The server is layered from main.ts inward to the domain

`main.ts` → `commands.ts` → `wiring.ts` → `interface/` | `infrastructure/` → `application/` → `domain/`
(dependency-cruiser, fallow; the rules are the `server` list of `web/lint/depcruise.json`).

Every package's `.dependency-cruiser.cjs` extends dependency-cruiser's `recommended-strict` preset (no deprecated
core module or package, no orphan) and adds the shared `rules` of `web/lint/depcruise.json`: no import of a test
file (`not-to-spec`), no optional or peer dependency (`optional-deps-used`, `peer-deps-used`), and shipped code
imports no dev dependency but its types (`not-to-dev-dep`). On the server, reached from `main.ts`, a use case
(`no-unreached-use-case`), a domain module (`no-unreached-domain`) and an adapter (`no-unreached-adapter`) nothing
reaches are errors, and every adapter in `infrastructure/` reaches `application/ports.ts` (the `required` rule
`adapter-implements-a-port`; the helpers the adapters share are named in its `pathNot`). In every package each test file
reaches the package's own code (the `required` rule `test-runs-product-code`, `tests/strict-and-true.md`). The stages run with
`-T err-long`, so a failure says why; `server/test/architecture/depcruise.test.ts` plants one violation per rule.

- `domain/`: pure rules and types. No I/O, no clock, no environment, no npm package but `@vikha/domain`.
- `application/`: use cases and the ports (`ports.ts` and an area's `<area>Ports.ts`: what is needed from outside, as
  interfaces). Every action of the page and of an agent is a use case here; the HTTP handler and the MCP tool both
  call it.
- `infrastructure/`: adapters behind the ports (PostgreSQL through Kysely, with migrations in `supabase/migrations/`;
  Jira, Confluence, the calendars, the NBU, files, telemetry).
- `interface/`: HTTP (Hono) and MCP (`/mcp`, the official SDK): parse, call a use case, answer. No rules here.
- `common/`: what infrastructure and interface share without depending on each other (JSON lines on stderr).
- `wiring.ts`: the composition root, the only place that reads the environment and wires adapters; `commands.ts`
  the commands (`serve`, `import-payments`, `authorize-calendar`, `agent-key`); `main.ts` hands the process to them.
- Data from outside is validated with zod at the boundary (`infrastructure/parse.ts`, `interface/bodies.ts`).
- Money is integer minor units (`Money` in `@vikha/domain`); a decimal string only in the database and on the wire.
