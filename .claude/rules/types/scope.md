---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**/*.py'
  - '**/tsconfig*.json'
  - 'pyproject.toml'
---

# The type checkers run strict, with no Any

What the type checkers (mypy strict with no `Any`; TypeScript strict with `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`) do not catch by themselves. Comments: `code-documentation/`.
