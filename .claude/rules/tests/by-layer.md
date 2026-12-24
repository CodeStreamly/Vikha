---
paths:
  - 'apps/*/server/test/**'
  - 'apps/*/web/test/**'
  - 'packages/*/test/**'
  - 'scripts/checks/tests/**'
  - '**/*.test.ts'
  - '**/test_*.py'
---

# Each layer is tested in its own shape

| Layer          | Test shape                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| domain         | pure inputs and outputs; a rule "for every X" gets a table of cases (`pytest.mark.parametrize`, a loop of `test()` over a table) |
| application    | through the use case, with every port a typed fake                                                                               |
| infrastructure | the adapter against a recorded response (`test/fixtures`) or a throwaway PostgreSQL; never the real Jira, Google or NBU          |
| interface      | HTTP in, JSON out, with the use cases faked                                                                                      |
| architecture   | one file per invariant, red when the source breaks it                                                                            |

**Property tests** stand beside the table where a rule must hold for every input (money never losing a minor unit or
its sign, days across month ends and leap days, every payment placed exactly once; the access rules have none yet,
#611): `test.prop` from `@fast-check/vitest`, in `<module>Properties.test.ts`. The seed is set for each test file
(`packages/domain/test/properties.ts`, a `setupFiles` of the server's and the shared domain's configs): fixed in a
mutation run, else `VIKHA_PROPERTY_SEED` or a fresh one, printed; a failure names it and its shrunk counterexample. A
property test is proven like any other: break the rule, see it fail.

**An integration test cleans up after itself**: a throwaway database, a temporary folder (`tmp_path`), nothing left
in the owner's data.
