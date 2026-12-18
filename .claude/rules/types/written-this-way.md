---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**/*.py'
  - '**/tsconfig*.json'
  - 'pyproject.toml'
---

# Types: rules the types enforce only if written this way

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
