---
id: VK-64
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# The naming convention is checked by the linter, not only written

**Why.** The owner, 13 Dec 2026: the naming convention (camelCase, snake_case, names per layer) should be held by
checks for our stack, not only by `.claude/rules/naming.md`. A rule an agent may skip is a wish; a lint error is a
fact. On that day no lint rule checked a name: `apps/gantt/web/lint/` holds size, comment and test rules, and
dependency-cruiser holds the layer boundaries, nothing for names.

**What.** Every point is a lint error in `bash scripts/quality.sh`, so the commit gate refuses a bad name; each with a
test that a bad name fails and a good one passes.

1. Identifiers, with typescript-eslint's `@typescript-eslint/naming-convention` (read in its docs, 13 Dec 2026):
   `typeLike` in PascalCase; an `interface` never `I[A-Z]…` (the rule's `custom: { regex: "^I[A-Z]", match: false }`);
   variables in camelCase or UPPER_CASE; booleans with a prefix `is`, `has`, `can`, `should`, `did`, `will` (the rule's
   `types: ["boolean"]`, which needs typed linting: check that `parserOptions` already has the project service, else
   add it).
2. Words that are no names (`helper`, `util`, `manager`, `data`, `info`, `new`, `old`, `legacy`, `temp`, `final`, `v2`)
   refused as a whole name, allowed as a part (`tempDir`): the rule's `custom` regex per selector.
3. File names: a custom rule in `apps/gantt/web/lint/rules/` (the project already writes its own there, so no new
   dependency): a `.ts` file in camelCase, a test `<file>.test.ts`, a migration `NNNN_snake_case.sql`.
4. Layers (`architecture.md`): a port in `application/ports.ts` named without `I` or `Port`; an adapter in
   `infrastructure/` named with its technology; no technology word (`Postgres`, `Kysely`, `Hono`, `Jira`, `Http`) in a
   name under `domain/` or `application/`. A custom rule reading the file's folder.
5. Python in `scripts/`: ruff's pep8-naming rules (`N`), after checking in ruff's docs which codes exist at the pinned
   version.
6. `naming.md` says which check holds each line; a line no check can hold (a name says what a thing does) stays a
   rule, read in review.

**Not in it.** Design patterns (a Strategy for more than three branches and the like) are not forced by a check: where
a pattern helps is an engineer's call; the complexity cap (8) and the function size cap already push a long `if`
chain apart.

**Done when.** A file or identifier that breaks points 1-5 fails `bash scripts/quality.sh` with the rule's message, the
existing code passes (renamed where it broke the convention), and each check has its test.
