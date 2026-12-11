---
id: VK-47
created: 2026-12-11
needs: []
milestone: Foundation
design: none (a guard of the work itself)
---

# Every stage of the gate says what it checked

**What.** `scripts/quality.sh` prints after each stage the last line of its log that counts something
(`scripts/checks/stage_report.py`). Eighteen stages print nothing on success (ruff, tsc, ESLint, prettier,
shellcheck, fallow, type-coverage, the builds, the roadmap, the guards, the hooks map), so their line shows no count,
and a stage that checked nothing looks the same as one that checked everything.

**How.** Each such stage's command reports what it covered in its own words: a flag that makes the tool count
(`ruff check --statistics`, `type-coverage --detail`, `eslint --format` with a count), or a line our own check
scripts print (`roadmap`, `guards`, `hooks`, `lint:shell`). The summary keeps one shape: what was found, then what
was checked.

**Done when.** Every stage of a full green run shows a count in its line; `stage_report.py`'s tests cover each new
wording; the full gate is green.
