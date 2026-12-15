---
id: VK-67
created: 2026-12-15
needs: []
milestone: Foundation
design: none
---

# Take the design system from its own repository

**Why.** The owner made a repository for the design system, `CodeStreamly/Vikha-design` (private; its clone on the
owner's Mac is `~/Projects/CodeStreamly/Vikha-Design`). The design session keeps the design system, its rules and
its threads there; this repository keeps the code and takes the built `bundle.js` of a named version from it.

**Waiting.** On 15 Dec 2026 the repository and the clone were empty. Look again (`gh repo view
CodeStreamly/Vikha-design --json isEmpty`) before starting; the design session publishes the first version.

**Done when.** `.claude/rules/design.md` takes a new version from that repository at a named commit or tag;
`apps/gantt/design-system/VERSION.json` → `source` names it; threads to Design go through its dialogs folder; the
twins (`Docs/Quality.md`, `scripts/checks/design_guard.py`'s docstring, `apps/gantt/README.md`) say the same.
