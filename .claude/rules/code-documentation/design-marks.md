---
paths:
  - 'apps/gantt/web/**/*.ts'
  - 'apps/gantt/server/**/*.ts'
  - 'packages/**/*.ts'
  - 'apps/gantt/web/*.mjs'
  - 'plugins/**/*.ts'
  - 'apps/gantt/web/tsdoc.json'
---

# A page part built before the designer drew it carries a `@knownIssue design` mark

**A page part built before the designer drew it** is a `@knownIssue` of category `design`, on the TSDoc block of
the component or function that carries the provisional choice, never a separate tag (`@todo`, `@needsDesign`):
`@knownIssue design - <what was decided without the designer> (VH-n)`, `VH-n` the card that takes the design. It is
built only from the design system's existing parts (`design/`), what the design must give is written on that card in the
same change, and the marker goes in the change that takes the design's version.

Built so only when the owner says to build before the design: the card goes to the designer (`status` Elicited, the
skill `move-a-task`), its commits say `Refs VH-n` and it stays open, and the commit that takes the design's version and
drops the mark says `Closes VH-n`; the card is set to Done by hand after the push.
