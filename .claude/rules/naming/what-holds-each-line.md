---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# Each naming rule is held by a named check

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
