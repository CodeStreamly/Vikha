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
- Every factory is pinned by a smoke test (`server/test/smoke/factories.test.ts`, `web/test/unit/fixtures.test.ts`):
  its defaults written out, a fresh object per call, an override that changes only its field, and a shape read from
  outside passing the parser the real answers pass.
- **ESLint refuses test data written in a test** (`vikha/no-inline-test-data`, every TypeScript test): an object of
  five or more fields, and a string with an email or a UUID, belong in a factory (a function named `make*`,
  `create*`, `build*` or `fake*`), in what a test passes to one, or in an assertion's call as the expected value.
  The repository checks' Python tests are not held by it: their data comes from `tests/fixtures/` and the fakes.
- A test overrides only the fields it asserts on.
- **Every name, company, email and amount is invented** (`Acme`, `dev-1`, `dana@acme.example`). Never a real
  person, client or figure from the owner's work, not even renamed (`workflow/never.md`).
- Dates are fixed in the test (`date(2026, 12, 7)`); the clock is a port and a test passes a fixed one. A test
  never depends on today, the time zone of the machine or the network.
