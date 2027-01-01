---
name: create-business-requirements
description: Writes an agreed product decision as a feature card of Vikha - why, who it is for, 3 to 7 acceptance criteria in the form "When ..., Vikha ...", what is not done, design and open questions - under its area's epic. Use when the owner agrees a feature or a design record brings one, before any code; also when a feature card is taken that is not yet in this shape.
argument-hint: '[the feature, in a few words]'
---

# Creating business requirements

A feature is written before it is built, and lightly: the card holds it, with no separate requirements, design or
task files (`.claude/rules/workflow/tasks.md`). A spec that takes longer to read than the code works against us, so
3 to 7 criteria, never dozens.

Copy this checklist and tick it off:

```
- [ ] 1. The decision is agreed, its source known
- [ ] 2. Not filed already; neighbours noted
- [ ] 3. Business facts asked, if missing
- [ ] 4. Body written from template.md
- [ ] 5. The card passes INVEST, each criterion SMART
- [ ] 6. Card created with its epic and labels, VH-n noted, links set, cards.py run
- [ ] 7. A big feature: its plan on the card
```

1. **Agreed**: a new task comes only from the owner's decision or a design record (`workflow/tasks.md`); anything
   else is a question to him first, a business question only, in his language, through AskUserQuestion.
2. **Not filed already**: search all cards, open and finished, at least three ways, then the reports of outside people
   (the skill `create-bug-report`, its `related.md`, Search and Link). A card already there is rewritten into this
   shape (`change_task` with `description` and `criteria`), never filed twice; the neighbours go under the body's last
   line `Related: VH-<m> (<why>)`.
3. **Missing business facts** are asked of the owner before writing; technical choices are decided, not asked (the
   skill `make-a-technical-decision`).
4. **Body**: fill [template.md](template.md) into a file in the scratchpad with the Write tool, every heading kept in
   its order, as the feature form (`.github/ISSUE_TEMPLATE/feature.yml`) writes it; [examples.md](examples.md) shows
   one done well. The criterion for a person without the right says both halves, how Vikha refuses and what they must not
   learn from the refusal, by the cases of `.claude/rules/security/what-a-refusal-tells.md`; a feature with nothing to
   hide says that in words. English, invented names only: the file is searched for a key's shape, an e-mail or web
   address and a private word before step 6.
5. **Checked before it is filed**: read `.claude/rules/workflow/a-good-card.md` and hold the card to INVEST and each
   criterion to SMART, line by line; what fails is rewritten, and what is too big is cut into cards. One test checks each
   criterion and carries its number (`test('AC2: ...')`).
6. **Create it** with Vikha's tool, the file's text as the description:

   ```
   create_task project: VH, type: task, parent: <epic>, status: <Backlog; Elicited when it is ordered from the design now; To Do when Dev takes it next>, labels: [<product|infrastructure|guard>, <stage>], title: <what a person can do, in plain words>, description: <the file's text>, criteria: [<AC1. When ...>, ...], by: <git config --local vikha.person>, comment: <the decision it comes from>
   ```

   The epic: that of the neighbours from step 2, else the open `Epic: <area>`, a card of type `epic` in
   `Docs/Tasks/cards.json`. The title says what a person gets, never how it is built. A feature that waits on another
   is added to that card's `blocks` (the skill `move-a-task`). Then `.venv/bin/python scripts/checks/cards.py`, alone
   in its call, so that the checks know the key. A session without Vikha's tools hands the filled template to the main
   session, which runs this step.

   One label is the task's kind, by what it changes (`workflow/tasks.md`, the order): `guard` when it guards the work
   itself (hooks, gates, the rules agents follow), `infrastructure`, or `product`. The other is the roadmap stage, as
   on its neighbours.

7. **A big feature** (several layers or screens, or more than one stage): its plan goes on the card as a comment
   (`comment_task`) before code: the stages (`workflow/staged-pull-requests.md`), each with the criteria it closes, and
   the contract between them (what the server answers and takes, the ports one stage gives the other). The contract
   lands first, as code: its shapes in `packages/` (`architecture/surfaces-and-packages.md`) and a test of the server's
   answer against them; then the stages run in parallel, one worker each, split where they touch no common file (the
   server and the page), never by the layers of one app.

## Filed from the design repository

Design loads this skill as a plugin of this repository and files with it, with Vikha's own tools. What differs there:

- **Skipped**: a step that names this repository's own scripts or files (`cards.py`, a known-issue mark, a commit
  here) is Dev's.
- **Where a requirement comes from**: the owner's own words, with the day, or a behaviour already drawn. A product
  choice neither answers is asked of him; when the card can wait for the answer, it goes under "Open questions" and
  the card stays in Backlog.
- **Behaviour only**: no part or component name, no file path, no link to the design repository, its prototype, its
  pull requests or its pictures; invented names only.
- **Criteria from the drawing**: the states a screen has are the criteria - what is shown, the way back, what a
  person without the right gets and must not learn from it, the empty and the failed state. One left out on purpose is
  named under "Not doing".
- **"Design"**: `To be drawn: designed on this card.` until its drawing is merged, then
  `Drawn in the design system.`; `None needed: no page change.` when nothing is drawn.
- **A record** (something saved and shown by role): the two tables of `.claude/rules/design/who-does-what.md` go
  into a comment on the card once it is drawn, not into the description.
- **A card In Progress** is Dev's: what it lacks goes into a comment, its description is not edited; only an owner's
  decision changes its criterion at once (`.claude/rules/design/what-stands-on-a-card.md`).
- **Status**: Backlog when filed, Elicited once ordered, Design Definition while it is drawn, Validation once the drawing is merged and the
  owner can open it, then as `move-a-task` says. A technical task of the product starts in Backlog.
- **After filing**: every part that draws the card names it (VH-n) in its doc comment, and the design's pull request
  names it in its first line.
