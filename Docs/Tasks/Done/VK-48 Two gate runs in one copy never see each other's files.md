---
id: VK-48
created: 2026-12-11
needs: []
milestone: Foundation
design: none (a guard of the work itself)
---

# Two gate runs in one copy never see each other's files

**What.** The trap tests (`scripts/checks/tests/test_traps.py`, `hookcalls.page_file`) write a probe file into
`apps/gantt/web/test/` for ESLint's type-aware rules; it is named per process, but while one run holds it, a second
run of `bash scripts/quality.sh` in the same copy (the owner's `pnpm run quality` beside the agent's) finds it as an
unused file in `fallow:dead-code` and fails.

**How.** `quality.sh` takes a lock (`.quality-reports/.lock`, `flock` or a pid file) and a second run waits for the
first or says which run holds it; or the probe moves to a folder the page's tsconfig includes and fallow ignores.

**Done when.** Two runs started together in one copy both end green, or the second says it waits for the first;
the full gate is green.
