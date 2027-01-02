---
name: create-bug-report
description: Files a defect that is not fixed now as a card of Vikha in the bug form's shape (type bug, under its area's epic) and returns its key for the known-issue mark; a security hole, fixed now or not, gets a card labelled Security and is told nowhere outside Vikha. Use when a defect seen - in a test, the security review, a live check, a worker's report or the owner's words - is left for later, and for every security hole; a small one fixed at once needs no card.
argument-hint: '[what is wrong, in a few words]'
---

# Creating a bug report

A bug found is one card, linked to its feature, and the feature goes out with it; which few hold a release, and which
few lines are mended at once with no card: `.claude/rules/agents/defects.md`.

Copy this checklist and tick it off:

```
- [ ] 1. A defect; searched three ways: not filed already, neighbours noted
- [ ] 2. Body written from template.md, neighbours under Related issues
- [ ] 3. Epic and labels picked (a hole: Epic: Security, label Security alone)
- [ ] 4. Card created, VH-n noted, links set, cards.py run
- [ ] 5. Marked with (VH-n) (a hole: no mark, fixed test first)
- [ ] 6. Reported with VH-n and its links
```

1. **A defect, not filed already, and what is near it**: follow [related.md](related.md): check it is a defect,
   search all cards three ways, then decide (a comment on the same one, a regression, or a new card) and note
   the neighbours to link.
2. **Body**: fill [template.md](template.md) into a file in the scratchpad with the Write tool. Every heading
   stays, in its order, as the bug form (`.github/ISSUE_TEMPLATE/bug.yml`) writes it; [examples.md](examples.md)
   shows three done well. English, invented names only, no secret, token or person's real data: the file is searched
   for a key's shape, an e-mail or web address and a private word before step 4.
3. **Epic and labels**: the epic of the neighbours found in step 1; else the open epic of its area, a card of type
   `epic` in `Docs/Tasks/cards.json`. One label is its kind, by what the fix changes (`workflow/tasks.md`, the order):
   `guard` when it guards the work itself (hooks, gates, the rules agents follow), `infrastructure`, or `product`. The
   other is the roadmap stage, as on the neighbours.
4. **Create it** with Vikha's tool, the file's text as the description:

   ```
   create_task project: VH, type: bug, parent: <epic>, status: <To Do when it is mended now, else Backlog>, priority: <by what a person loses>, labels: [<product|infrastructure|guard>, <stage>], title: <the defect, in plain words>, description: <the file's text>, by: <git config --local vikha.person>, comment: <how it was found>
   ```

   The title says what is wrong, never the fix; one left in Backlog says in its text what a person loses meanwhile, and
   each criterion it has passes SMART (`.claude/rules/workflow/a-good-card.md`). The answer names its key. Then link it
   to the feature it was found in («Grew out of»), set the links [related.md](related.md) names and run `.venv/bin/python scripts/checks/cards.py`, alone in its call, so that the checks know the key. A
   session without Vikha's tools (a worker, a cloud session) hands the filled template back in its report, and the
   main session runs this step.

   **A security hole** (someone could read, change or reach what they should not), small or not, is told
   nowhere in public until its fix is released, since the repository is public and users run the last release
   (`SECURITY.md`):
   1. Its card holds all of it, since the workspace is private: `parent` `Epic: Security`, `labels` `["Security"]` and
      no other (`cards.json` keeps the labels, so one that names an area would tell where it is), the title and the
      template as for any defect, its Severity `low|medium|high|critical` (critical: anyone from outside; high: a
      member reaches another workspace; medium: a member oversteps inside the own workspace; low: little to gain). The
      last example in [examples.md](examples.md).
   2. Its links stand on its own card alone: a neighbour's card gets no comment about it, since that card's words are
      copied into commits and pages.
   3. The code gets no mark and no test until the fix. One by which somebody outside a company reaches what is in it is
      fixed before every other task; any other waits by its priority. The fix's test and its commit say what the code
      does now, never the word hole or how it was used:
      `fix(VH-n): a receipt's file is served only to its own workspace`.
   4. Once the release is out, those who run Vikha are told by an advisory, on the owner's yes, asked through
      AskUserQuestion. Its private draft is made then: a file in the scratchpad, `# <summary>` on the first line,
      `severity: <the card's>` on the second, then the card's text as plain lines, and alone in its call, from the
      root, `.venv/bin/python scripts/checks/advisory_draft.py <file>`, which prints its `GHSA-...` id. An agent
      never publishes it. A hole someone reported through GitHub has its advisory from the start: the card names it.

5. **Then, in the same turn**: the mark at the spot, `@knownIssue <category> - <what is wrong> (VH-n)`, and its test
   expected to fail (`.claude/rules/tests/known-bugs.md`). They go with the feature's own commit, or as
   `chore(VH-n): <what is marked>` with `Refs VH-n`. A security hole gets neither.
6. **Report it** in the answer's **Noticed along the way**: `VH-n` and its links, and "fixed" with its test or
   "marked" at `file:line`.

## Filed from the design repository

Design loads this skill as a plugin of this repository and files with it, with Vikha's own tools. What differs there:

- **Skipped**: the known-issue mark, `cards.py` and the commit in this repository are Dev's.
- **A security hole** seen from the design side is a card labelled `Security`, as in step 4, and Dev is told its key by
  a message; Design writes it in no issue, commit or pull request.
- **A defect of the product** (seen on the owner's stand of Dev's build, or in what the server sends): "Where in
  Vikha" names the screen and the steps. Design names no file of the product; Dev adds the place when taking it.
- **A defect of the drawing a person sees**: type bug under the epic "Design system", label `product`. It may name
  the design system's part and file.
- **A defect of Design's own checks, hooks or rules**: type bug under the epic "Process and guards", label `guard`.
- **When**: a defect fixed in the same stretch of work gets no card, its commit is the record; one that stays until
  the next stretch is filed the same minute, even when it is not yet clear that it is a defect - the card then says
  what is not established.
- **Status**: a defect of the product starts in To Do when it is to be mended now, else in Backlog; one of the drawing in Elicited; one of Design's own checks, hooks
  or rules in Design Definition, never in To Do, which is Dev's.
