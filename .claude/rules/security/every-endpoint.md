---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/server/src/wiring.ts'
  - 'apps/*/web/src/infrastructure/**'
  - 'apps/*/compose.yaml'
  - 'apps/*/.env.example'
---

# Every endpoint checks who calls and what they may see

| Every endpoint                  | Do                                                                                                                                                                                                                                                                                                                                                                                                    | Never                                                           |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| knows who calls                 | resolve the person from a verified session; none means 401 (`interface/signIn.ts`). A copy whose every host name is local (its setting, never the request's Host header) lets anyone enter by name or by an account, each into a workspace of their own (`interface/hosts.ts`, `interface/who.ts`, `interface/startAndBack.ts`); a copy with no sign-in that answers a public name refuses everything | trust the page, a header the browser sets, or an id in the body |
| validates input at the boundary | parse the body, query and path with a zod schema (`interface/bodies.ts`), a size limit                                                                                                                                                                                                                                                                                                                | read a field and cast it                                        |
| scopes by workspace             | the workspace and the person's rights are in the query's `WHERE` (and behind it, row-level security once on Supabase)                                                                                                                                                                                                                                                                                 | read or write a row by its id alone                             |
| answers                         | only the fields the person may see: money, rates and closed fields only with that right (`product/`)                                                                                                                                                                                                                                                                                                  | send a whole row and let the page hide parts                    |
| writes                          | through a use case that records who, when and why                                                                                                                                                                                                                                                                                                                                                     | a write from the interface layer                                |
