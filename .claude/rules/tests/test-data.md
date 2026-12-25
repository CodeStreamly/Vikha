---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# Test data comes from fixtures, so one change updates one place

**Change an entity, update one fixture, every test still works.**

| Need                  | Use                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a valid object        | a factory `make<Thing>()` in the tier's fixtures (`server/test/factories.ts`, `web/test/fixtures.ts`) with valid, minimal defaults and `Partial` overrides |
| data read from a file | `test/fixtures/*.json`, `*.toml`: the shape an adapter really receives                                                                                     |
| a fake for a port     | a typed fake that satisfies the port (Protocol in Python, the interface in TypeScript); no casts                                                           |

- A factory returns a fresh object on each call; nothing built at import time is shared between tests.
- **A TypeScript factory types no name, company, email, record id, amount or day**: it draws them from
  `@vikha/domain/testing`, a seeded generator that starts over before every test (`VIKHA_DATA_SEED` tries another
  seed). It types only its fixed defaults (a status, a kind, a flag, an empty list) and its references into the
  fixtures' plan, each a named constant. The page's `test/fixtures.ts` does so; other fixtures still type theirs (#601).
- A test reads an invented value from the object it built, and types a value only when it is the input of the rule it
  checks.
- Every factory is pinned by a smoke test (`server/test/smoke/factories.test.ts`, `web/test/unit/fixtures.test.ts`):
  its fixed defaults written out, the others proved to change with the seed (`sameUnderTwoSeeds`), a fresh object per
  call, an override that changes only its field, and a shape read from outside passing the parser the real answers
  pass.
- **ESLint refuses test data written in a test** (`vikha/no-inline-test-data`, every TypeScript test): an object of
  five or more fields, and a string with an email or a UUID, belong in a factory (a function named `make*`,
  `create*`, `build*` or `fake*`), in what a test passes to one, or in an assertion's call as the expected value.
  The repository checks' Python tests are not held by it: their data comes from `tests/fixtures/` and the fakes.
- A test overrides only the fields it asserts on.
- **A value typed all the same is invented too** (`Acme`, `dev-1`). Never a real person, client or figure from the
  owner's work, not even renamed (`workflow/never.md`).
- The clock is a port and a test passes a fixed one. A test never depends on today, the time zone of the machine or
  the network.
