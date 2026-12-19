---
paths:
  - 'apps/*/web/**'
  - 'apps/*/design-system/**'
---

# Only the design system draws; the page only mounts it

- **The page draws nothing of its own.** Every atom, molecule, organism, view, token, icon and text style comes from
  the design system in `apps/gantt/design-system/` (`index.d.ts` lists the API). `presentation/` only mounts
  `GanttApp` and passes props and callbacks. ESLint fails an element created anywhere else, and in `presentation/`
  an element by its tag, a `style`, a class, inline CSS or raw markup (`apps/gantt/web/lint/drawing.ts`). No CSS, colours,
  spacing or fonts of our own, and no browser dialog (`alert`, `confirm`, `prompt`: ESLint's `no-alert`): a question
  to the person is the design system's too.
- The design system is made by **Design**, in its own repository `CodeStreamly/Vikha-design` (private); its clone
  on the owner's Mac is `~/Projects/CodeStreamly/Vikha-Design`, a plain copy Dev reads and pulls, and where it writes only its own
  threads (`design/when-the-design-lacks-something.md`). The
  prototype lives there too (`prototype/`) and Design publishes it as an artifact; Dev takes nothing from it. The
  design system is vendored here **unchanged**: `apps/gantt/design-system/VERSION.json` holds the source, the
  version and each file's sha256, and `scripts/checks/tests/test_repository.py` fails on any edit.
