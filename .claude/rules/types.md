---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**/*.py'
  - '**/tsconfig*.json'
  - 'pyproject.toml'
---

# Types

What the type checkers (mypy strict with no `Any`; TypeScript strict with `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`) do not catch by themselves. Comments: `code-documentation.md`.

## Escaping the type system

| Construct                                              | Source                                                                                                                           | Tests                                                                               |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `Any` / `any`                                          | banned (mypy `disallow_any_*`, `no-explicit-any`, `no-unsafe-*`)                                                                 | banned                                                                              |
| unknown data from outside (JSON, a file, an HTTP body) | `object` / `unknown`, validated at the boundary: zod in the server, a narrowing function in the page, `parsing.py` in the checks | the same                                                                            |
| `cast(...)` / `as X`                                   | banned; fix the type or the seam. `as const` and `satisfies` are fine                                                            | only to build a deliberately invalid input, explained in the test file's header     |
| `# type: ignore`, `@ts-ignore`, `@ts-nocheck`          | banned                                                                                                                           | banned                                                                              |
| `@ts-expect-error`                                     | banned                                                                                                                           | only to prove the types reject something, with the reason in a TSDoc block above it |
| `x!` non-null assertion                                | banned; narrow with a guard                                                                                                      | banned; narrow with an assertion first                                              |
| a per-module mypy override (`pyproject.toml`)          | only for an adapter at an untyped library's edge, which hands on only validated types                                            | never                                                                               |

What holds the ban: `scripts/checks/content_guard.py` refuses new `any`, `as any`, `@ts-ignore`, `@ts-nocheck`,
`Any` and `# type: ignore` as they are written, and its stage `content` finds any already in the repository; ESLint
(`no-explicit-any`, `no-unsafe-*`) and the stages `type-coverage` (`--strict --at-least 100`: page, server, shared
domain, plugin) refuse
a hidden `any` in TypeScript; mypy's `disallow_any_expr` refuses every expression of type `Any` in Python outside the
boundary modules listed in `pyproject.toml`'s `[[tool.mypy.overrides]]`. Of the repository checks only
`scripts/checks/parsing.py` is there: JSON, TOML and regular-expression groups become `Json` and `str` in it, and
every other check reads them through it. `config_guard.py` refuses growing that list, and
`scripts/checks/tests/test_traps.py` proves each gate still refuses its violation.

A fake for a port satisfies the port (`satisfies Port` in TypeScript, the Protocol in Python), so it needs no cast.

## Rules the types enforce only if written this way

- **Make the wrong state unrepresentable.** A closed set is a `Literal` union or an enum, not a `str`; a record with
  two shapes is a tagged union, not one type with optional fields.
- **Required means required.** An owned row's owner is `workspace_id: str`, never optional.
- **`?` means "may be absent"** (`exactOptionalPropertyTypes`); a property that may hold `undefined` is written
  `prop?: T | undefined`. In Python, `x: T | None = None` only when "none" is a real state.
- **An indexed read may be missing** (`noUncheckedIndexedAccess`, `dict.get`): handle it before use.
- **Inputs are not mutated.** A function returns a new value; domain types are frozen (`frozen=True`,
  `Readonly<>`, `readonly` arrays).
- **A match over a union names every member.** Python: `match` with `assert_never` in the last arm. TypeScript:
  `switch-exhaustiveness-check`, and a `default` only as `const unhandled: never = x` and a throw.
- **Money is `numeric` in the database and a `Money` value object (integer minor units and a currency) in code**,
  never a float; dates are `date` / ISO
  strings, times carry a zone. `Money` lives in `packages/domain/src/money.ts`, shared by the server and the page;
  a decimal string only in the database and on the wire, and it is rounded only when shown.
