---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# Naming

Every name we write: modules, files, functions, types, tests. Database names: `database.md` §Naming. Words that
mean a domain thing (milestone, payment, receipt, procurement, workspace) are the ones `product.md` uses; one
concept has one word everywhere, from the table to the page.

## Words

- A name says what a thing is or does. `new`, `old`, `legacy`, `v2`, `temp`, `final`, `helper`, `util`, `manager`,
  `data`, `info` are not names; as a role they are fine (`next_run`, `temp_dir`).
- A changed value is named by its role in the change: `before` / `after`, `requested`, `target`.
- An abbreviation is a word: `jira_id`, `httpUrl`, `loadPlan`. Units go into the name when the type does not carry
  them: `hours`, `days`, `amount_usd`.
- Booleans read as a statement: `is_paid`, `hasReceipts`, `canEdit`.

## Identifiers

| What             | Python                                                             | TypeScript                                              |
| ---------------- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| a use case       | a verb phrase: `record_receipt`, `build_plan`                      | the same: `recordReceipt`, `buildPlan`                  |
| a port           | the thing it provides: `PaymentsStore`, `Clock`                    | the same, no `I` prefix                                 |
| an adapter       | the technology and the port: `PostgresPaymentsStore`, `JiraSource` | the same: `HttpPlanSource`                              |
| a type           | a noun: `Payment`, `Receipt`, `PlanItem`                           | the same                                                |
| a constant       | `UPPER_SNAKE`                                                      | `UPPER_SNAKE` for true constants, `camelCase` otherwise |
| a private member | a leading `_`                                                      | `#` or not exported                                     |

## Files

- Python: `snake_case.py` after what the module holds (`payments.py`, `google_calendar.py`).
- TypeScript: `camelCase.ts` after the topic the module holds (`money.ts`, `timeOff.ts`, `updaterClient.ts`); a
  module that holds one export may carry its name.

## By layer (TypeScript; folders: `architecture.md`)

- `domain/`: a type is a noun (`Milestone`, `Money`); a rule is a function named by what it answers (`isLate`,
  `dueDate`, `placeItems`). No technology words.
- `application/`: a use case is a verb phrase (`refreshPlan`, `recordRate`); every port lives in `ports.ts`, named by
  what it provides (`PlanSource`, `Clock`), never `I…` or `…Port`.
- `infrastructure/`: an adapter is the technology and the port (`PostgresRatesStore`, `JiraPlanSource`); a folder per
  technology (`database/`, `atlassian/`); boundary parsing in `parse.ts`.
- `interface/` (server) and `presentation/` (page): a handler is named by its route or tool, never by a rule; an MCP
  tool name is the use case in `snake_case` (`refresh_plan`); a component keeps the design system's name.
- A migration: `<UTC YYYYMMDDHHmmss>_snake_what_it_does.sql`, made by `supabase migration new` (`database.md`).
- A task: an issue titled in plain words; its copy is `<number> <title>.md`, written by `tasks_pull.py` (`workflow.md`).

## Tests

- A Python test file: `test_<module>.py`; a test: `test_<what_happens>` written as a sentence
  (`test_a_receipt_after_the_due_date_is_late`).
- A TypeScript test file: `<file>.test.ts`; a test name is a sentence about behaviour, not a method name.
- A fixture factory: `make_<thing>()` / `makeThing()`; a fake: `Fake<Port>`; a recorded response:
  `tests/fixtures/<source>_<what>.json`.

## Renaming

A change that touches a bad name renames it, with every importer, test and doc that mentions it, in the same commit.

## What holds each line

| Line                                                                                                              | Held by                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| TypeScript: a type in PascalCase, an interface never `I…`, values in camelCase or UPPER_CASE                      | `@typescript-eslint/naming-convention` (`apps/gantt/web/lint/naming.ts`), every package |
| TypeScript: a boolean starts with `is`, `has`, `can`, `should`, `did`, `will`                                     | the same                                                                                |
| TypeScript: `data`, `info`, `helper`, `util`, `manager`, `new`, `old`... refused as a whole name                  | the same                                                                                |
| A TypeScript file in camelCase, a test `<file>.test.ts`                                                           | `vikha/file-name`                                                                       |
| No technology word and no outside service's name in `domain/` and `application/`; a port never `…Port`            | `vikha/layer-names`                                                                     |
| A migration `<UTC YYYYMMDDHHmmss>_snake_case.sql`, a real moment, no two at one second                            | `apps/gantt/server/test/architecture/migrations.test.ts`                                |
| Python: modules, functions and variables in snake_case, classes in CapWords, constants in UPPER_SNAKE             | ruff's pep8-naming rules (`N`, on through `select = ["ALL"]` in `pyproject.toml`)       |
| A name says what a thing does; a use case is a verb phrase; an adapter names its technology; one word per concept | review: no check can read intent                                                        |
