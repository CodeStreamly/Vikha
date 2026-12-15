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

**Left.** The rule and `apps/gantt/README.md` point at the repository. Its first commit (`3cfe21f`) holds design
version `1797353887-c20e`; this repository still vendors `1797067762-7094` from the artifact. Taking that version
(files by `VERSION.json`, `source` naming the repository and commit, the page checked) closes the task.

**Done when.** `.claude/rules/design.md` takes a new version from that repository at a named commit or tag;
`apps/gantt/design-system/VERSION.json` → `source` names it; threads to Design go through its dialogs folder; the
twins (`Docs/Quality.md`, `scripts/checks/design_guard.py`'s docstring, `apps/gantt/README.md`) say the same.
