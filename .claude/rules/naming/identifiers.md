---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# Identifiers follow each language's case

What a use case, a port, an adapter and a type are called: `naming/by-layer.md`. Their case and the check that holds
it: `naming/what-holds-each-line.md`. Beside those:

| What             | Python (the repository checks) | TypeScript                                              |
| ---------------- | ------------------------------ | ------------------------------------------------------- |
| a function       | `snake_case`: `record_receipt` | `camelCase`: `recordReceipt`                            |
| a constant       | `UPPER_SNAKE`                  | `UPPER_SNAKE` for true constants, `camelCase` otherwise |
| a private member | a leading `_`                  | `#` or not exported                                     |
