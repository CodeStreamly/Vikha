---
name: write-a-product-page
description: Writes or updates a page of what Vikha does (Docs/Product) in the same change as the function - finds the pages the change makes untrue, compares them with the code and the running app, keeps each to one question, wires it into its hub and the menu. Use when a change alters what a person or an agent can do, see or is refused in Vikha, when a design version is taken, when a function has no page yet, or when asked to describe or document a part of Vikha.
---

# Writing a page of what Vikha does

One page answers one question, in the words of the person who asks it. It goes into the same commit as the function.

1. **List what changed for a person**: what they can now do, see or are refused, what an earlier change built and this
   one makes reachable, and what the example company now shows (`infrastructure/demo/`). Asked to describe a part with
   no change: what it does today. A design version is compared with the one before (`git show origin/main:<path>` of
   `apps/gantt/design-system/bundle.js`) twice: its English texts, then, split at the `// src/` comments, the modules of
   the areas the pages describe, since a changed rule often has no new word.
2. **Find the pages by their words**: from `Docs/Product.md` to the hub of the area, then search `Docs/Product` for the
   words of each thing on the list; for a design version read every page. The changed files' names come second
   (`grep -rl`), a hub links to no code.
3. **Decide for each thing on the list**, and give the list with its decisions in the report:
   - Untrue now, by this change or an earlier one: mend the line. Still true: leave it.
   - New: a line where it belongs. A page of its own when it answers a question of its own, or when the page would grow
     past what the check allows: then a question moves out whole, no fact is cut to fit.
   - Reached by no screen and no tool, or drawn and not kept: not described. Only its line under «Not yet» stays,
     reworded when a part of it is done, gone when all it says is done, though its issue is open. Offered and then
     refused: that line says so.
4. **Read the truth**: the code and its tests, the decision in `.claude/rules/product/`, the agent's tool. That a thing
   is drawn in the bundle does not mean it works: see in `web/src/presentation/` (`savingProps.ts`, `ganttPage.ts`) that
   the page hands on its callback and the data its words need, and that the server keeps it. Then look at it in the
   running app with invented data (the skill `run-vikha`), also where it is not offered: a sentence with no condition
   says «always». A worker, who does not start the app, lists in the report what to look at.
5. **Write in this order**: what a person gets; how it works, with one example in figures where there is a sum or a day;
   who may do it; with an agent; `## Not yet` (in a hub `## Not built yet`: what the whole area lacks), each line with
   an open issue in its first row; the links to the code. `Docs/Product/money/expected.md` is one done well. No plans,
   no reasons, no announcement of a version; every «it» has something clear to stand for.
6. **Where Vikha does otherwise than the page would have to say**, that is a defect (`agents/defects.md`), never
   smoothed over in the text: the page says what holds today; a worker lists the defect in the report.
7. **Wire it and check**: the hub's line and `docs.json`, then
   `bash scripts/quality.sh docs-site english format:prettier`; mend what it names and run it again. It sees the shape
   only: that the text is true rests on step 4.
