# Each fact lives in one place; everything else links to it

Never copied, redrawn or restated elsewhere:

- a product decision (how Vikha works, for longer than one task) in `.claude/rules/product/`; Design reads it there;
- what a person can do in Vikha in `Docs/Product/`;
- a technical decision in the task that brings it (`agents/technical-decisions.md`);
- the work to do in its task on the board: a link to the decision it builds and the criteria its tests check, never
  the decision told again; its stage plan says how it is built;
- a version in its catalog, any other rule in `.claude/rules/`;
- what the code is and does in the code and its TSDoc: no document, rule or skill retells a folder's layout, a list of
  what exists, a table of settings or an endpoint's answer; a count lives only in the test that guards it.

A copy kept for a tool (the task copy in `Docs/Tasks/`) is not in git and is never edited.
