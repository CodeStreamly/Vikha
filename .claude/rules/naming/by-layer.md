---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# Each layer names things in its own words

- `domain/`: a type is a noun (`Milestone`, `Money`); a rule is a function named by what it answers (`isLate`,
  `dueDate`, `placeItems`). No technology words.
- `application/`: a use case is a verb phrase (`refreshPlan`, `recordRate`); a port lives in `ports.ts`, or with the
  others of its area in `<area>Ports.ts` (`signInPorts.ts`), named by what it provides (`PlanSource`, `Clock`), never
  `I…` or `…Port`.
- `infrastructure/`: an adapter is the technology and the port (`PostgresRatesStore`, `JiraPlanSource`); a folder per
  technology (`database/`, `atlassian/`); boundary parsing in `parse.ts`.
- `interface/` (server) and `presentation/` (page): a handler is named by its route or tool, never by a rule; an MCP
  tool name is the use case in `snake_case` (`refresh_plan`); a component keeps the design system's name.
- A migration: `<UTC YYYYMMDDHHmmss>_snake_what_it_does.sql`, made by `supabase migration new` (`database/`).
- A task: an issue titled in plain words; its copy is `<number> <title>.md`, written by `tasks_pull.py` (`workflow/`).
