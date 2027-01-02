---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**/*.py'
  - '**/tsconfig*.json'
  - 'pyproject.toml'
---

# No escape from the type system without its reason

| Construct                                              | Source                                                                                                                           | Tests                                                                               |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `Any` / `any`                                          | banned (mypy `disallow_any_*`, `no-explicit-any`, `no-unsafe-*`)                                                                 | banned                                                                              |
| unknown data from outside (JSON, a file, an HTTP body) | `object` / `unknown`, validated at the boundary: zod in the server, a narrowing function in the page, `parsing.py` in the checks | the same                                                                            |
| `cast(...)` / `as X`                                   | banned; fix the type or the seam. `as const` and `satisfies` are fine                                                            | only to build a deliberately invalid input, explained in the test file's header     |
| `# type: ignore`, `@ts-ignore`, `@ts-nocheck`          | banned                                                                                                                           | banned                                                                              |
| `@ts-expect-error`                                     | banned                                                                                                                           | only to prove the types reject something, with the reason in a TSDoc block above it |
| `x!` non-null assertion                                | banned; narrow with a guard                                                                                                      | banned; narrow with an assertion first                                              |
| a per-module mypy override (`pyproject.toml`)          | only for an adapter at an untyped library's edge, which hands on only validated types                                            | never                                                                               |

What holds the ban: the stage `content` (`scripts/checks/content_guard.py`) finds `any`, `as any`, `@ts-ignore`,
`@ts-nocheck`, `Any` and `# type: ignore` in the repository; ESLint
(`no-explicit-any`, `no-unsafe-*`) and the stages `type-coverage` (`--strict --at-least 100`: page, server, shared
domain, plugin) refuse
a hidden `any` in TypeScript; mypy's `disallow_any_expr` refuses every expression of type `Any` in Python outside the
boundary modules listed in `pyproject.toml`'s `[[tool.mypy.overrides]]`. Of the repository checks only
`scripts/checks/parsing.py` is there: JSON, TOML and regular-expression groups become `Json` and `str` in it, and
every other check reads them through it; that list does not grow, and
`scripts/checks/tests/test_traps.py` and `test_traps_python.py` prove each gate still refuses its violation.

A fake for a port satisfies the port (`satisfies Port` in TypeScript, the Protocol in Python), so it needs no cast.
