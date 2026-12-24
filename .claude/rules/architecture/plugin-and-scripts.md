---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# The plugin and the scripts are held to the same strict checks

- `plugins/vikha-time`: `claude plugin validate`, then `tsc` with the same strict options against the Claude Code
  plugin API vendored in `vendor/claude-code.d.ts` (refresh it when Claude Code updates; the file says how; `validate`
  reports a type error and still passes, hence `tsc`), then ESLint with the page's type-checked and comment rules
  (`eslint.config.mjs` there, run by the page's ESLint).
- Every shell script passes shellcheck with every optional check on. A repository check with logic of its own
  (`scripts/checks/`) is typed and tested (`scripts/checks/tests`, at least 95% coverage, `.coveragerc`).
