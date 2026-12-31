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

Each package's `.dependency-cruiser.cjs` adds the shared rules of `web/lint/depcruise.json` to dependency-cruiser's
`recommended-strict` preset; what a rule refuses is its `comment` there, or the preset's own for a rule the preset
brings. The stages run with `-T err-long`, so a failure says why; `server/test/architecture/depcruise.test.ts` plants
one violation per rule.

- `domain/`: pure rules and types. No I/O, no clock, no environment, no npm package but `@vikha/domain`.
- `application/`: use cases and the ports (`ports.ts` and an area's `<area>Ports.ts`: what is needed from outside, as
  interfaces). Every action of the page and of an agent is a use case here; the HTTP handler and the MCP tool both
  call it.
- `infrastructure/`: adapters behind the ports (PostgreSQL through Kysely, with migrations in `supabase/migrations/`;
  Jira, Confluence, the calendars, the exchange rates, files, telemetry).
- `interface/`: HTTP (Hono) and MCP (`/mcp`, the official SDK): parse, call a use case, answer. No rules here.
- `common/`: what infrastructure and interface share without depending on each other (JSON lines on stderr).
- `wiring.ts`: the composition root, the only place that reads the environment and wires adapters; `commands.ts` the
  commands (`serve` and those an administrator runs); `main.ts` hands the process to them.
- Data from outside is validated with zod at the boundary (`infrastructure/parse.ts`, `interface/bodies.ts`).
- Money is integer minor units (`Money` in `@vikha/domain`); a decimal string only in the database and on the wire.
