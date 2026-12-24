# Each fact lives in one place; everything else links to it

Each fact lives in one place; everything else links to it and never copies, redraws or restates it:

- a product decision (how Vikha works, for longer than one task) in `.claude/rules/product/`, our Confluence;
- a technical decision in the task that brings it (`agents/technical-decisions.md`);
- the work to do in its task on the board: a link to the decision it builds and the criteria its tests check, never
  the decision told again; its stage plan says how it is built, never what was decided;
- a version in its catalog, any other rule in `.claude/rules/`;
- what the code is and does in the code and its TSDoc: no document, rule or skill retells a folder's layout, a list of
  what exists, a table of settings or an endpoint's answer; a count lives only in the test that guards it.

A copy kept for a tool (the task copy in `Docs/Tasks/`) is not in git and is never edited.
