---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Tests run in tiers, in random order, above their coverage floors

- Tiers: the server's `test/unit` (pure, fakes for every port), `test/interface` (the HTTP server over fakes),
  `test/integration` (adapters against fakes or a throwaway `gantt_test_*` database on the local Supabase's
  PostgreSQL), `test/architecture`, `test/smoke`; the page: `test/unit`, `test/integration`, `test/lint`, `test/vendor`.
- Every test asserts. Every file at least 90 % covered, every domain file and every file about sign-in, rights and money
  100 % (`apps/gantt/web/lint/coverage.json`, `tests/coverage.md`); a change's own lines are mutated in a run of their
  own, the full mutation floors are in each `stryker.config.json` and only go up.
- Tests run in a random order (Vitest `sequence.shuffle`, `node --test --test-randomize`, pytest-randomly for the
  checks): none may depend on another's leftovers. A failure names its seed; repeat it with `--sequence.seed=<n>` /
  `--test-random-seed=<n>` / `--randomly-seed=<n>`.
- **The server's test files of one worker share the modules they load** (`server/vitest.config.ts`), so what one file
  leaves, the next one meets. A file puts back what it changes in the process and closes what it opens;
  `server/test/leftBehind.ts` fails one that leaves changed the environment, the working folder, the exit code, the
  clock, a global or a listener of the process. A changed prototype and an open file it does not see.
- A test helper replaces, spies on or hooks nothing as it is read, but in a function the file calls. A file that calls
  `vi.mock` or `vi.doMock` by that name is run apart by itself (in other words the call is refused), and so is every
  file of a mutation run.
