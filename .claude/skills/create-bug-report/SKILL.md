---
name: create-bug-report
description: Files a defect that is not fixed now as a Vikha board issue in the bug form's shape (type Bug, under its area's epic) and returns its number for the known-issue mark; a security hole, fixed now or not, goes into a private draft advisory first. Use when a defect seen - in a test, the security review, a live check, a worker's report or the owner's words - is left for later, and for every security hole; a small one fixed at once needs no issue.
argument-hint: '[what is wrong, in a few words]'
---

# Creating a bug report

A defect left for later is one issue on the board; a small one is fixed at once with no issue
(`.claude/rules/agents/defects.md`), so this starts with the decision that it is not fixed now, or that it is a
security hole.

Copy this checklist and tick it off:

```
- [ ] 1. A defect; searched three ways: not filed already, neighbours noted
- [ ] 2. Body written from template.md, neighbours under Related issues
- [ ] 3. Epic, label and milestone picked (a hole: the epic only)
- [ ] 4. Issue created (a hole: its advisory first), #n noted, links set
- [ ] 5. Marked with (#n) (a hole: no mark, fixed test first)
- [ ] 6. Reported with #n and its links
```

1. **A defect, not filed already, and what is near it**: follow [related.md](related.md): check it is a defect,
   search all issues three ways, then decide (a comment on the same one, a regression, or a new issue) and note
   the neighbours to link.
2. **Body**: fill [template.md](template.md) into a file in the scratchpad with the Write tool. Every heading
   stays, in its order, as the bug form (`.github/ISSUE_TEMPLATE/bug.yml`) writes it; [examples.md](examples.md)
   shows three done well. English, invented names only, no secret, token or person's real data: the board is public,
   so the file is searched for a key's shape, an e-mail or web address and a private word before step 4.
3. **Epic, label, milestone**: the epic of the neighbours found in step 1; else the open epic of its area, from
   `gh issue list --repo CodeStreamly/Vikha --state open --search "type:Epic" --limit 50`. Beside `bug`, the label of
   its kind, by what the fix changes (`workflow/tasks.md`, the order): `guard` when it guards the work itself (hooks,
   gates, the rules agents follow), `infrastructure`, or `product`. The milestone is the roadmap stage, read from the
   epic or its neighbours (`gh issue view <epic> --repo CodeStreamly/Vikha` prints `milestone:`); the stages are the
   repository's milestones on GitHub (`workflow/task-copy.md`).
4. **Create it**, the command alone in its call, from the repository's root (it runs outside the sandbox only so):

   ```
   gh issue create --repo CodeStreamly/Vikha --type Bug --parent <epic> --label bug --label <product|infrastructure|guard> --milestone "<stage>" --title "<the defect, in plain words>" --body-file <file>
   ```

   The title says what is wrong, never the fix. Then set the links [related.md](related.md) names (`blocked by`,
   a sub-issue). A worker in its own worktree cannot reach GitHub: it hands the filled template back in its
   report, and the main session runs this step.

   **A security hole** (someone could read, change or reach what they should not), small or not, is told
   nowhere in public until its fix is released, since the repository is public and users run the last release
   (`SECURITY.md`):
   1. Its details go to a file in the scratchpad: `# <summary>` on the first line,
      `severity: low|medium|high|critical` on the second (critical: anyone from outside; high: a member reaches
      another workspace; medium: a member oversteps inside the own workspace; low: little to gain), then the
      template's sections as plain lines, the neighbours under Related issues (the last example in
      [examples.md](examples.md)). Then, alone in its call, from the root:

      ```
      .venv/bin/python scripts/checks/advisory_draft.py <file>
      ```

      It creates a draft advisory only the repository's administrators see and prints its `GHSA-...` id.

   2. The board's issue is created after it, under `Epic: Security` (its number from
      `gh issue list --repo CodeStreamly/Vikha --search "Epic in:title Security"`), titled
      `Security hole, details in private advisory <GHSA id>`, its body that sentence and the severity only: no
      place, no cause, no steps, no link to a neighbour, no label of a kind and no milestone (they would say where
      it is).
   3. The code gets no mark, and no comment or public issue says where it is. It goes ahead of every other task,
      guards too; its test and its commit say what the code does now, never the word hole or how it was used:
      `fix(#n): a receipt's file is served only to its own workspace`.
   4. The session's task list keeps `#n: ⏳ the release - full body, the owner's yes to publish <GHSA id>`;
      once the release is out, the issue gets the advisory's text and the owner is asked, through
      AskUserQuestion, to publish the advisory. An agent never publishes it.

5. **Then, in the same turn**: the mark at the spot, `@knownIssue <category> - <what is wrong> (#n)`, committed alone
   as `chore(#n): <what is marked>` with `Refs #n`. A security hole gets no mark and is fixed at once: its test first,
   red on the defect, then the code, the commit `fix(#n): ...` with `Closes #n` and the skill `check-a-fix`.
6. **Report it** in the answer's **Noticed along the way**: `#n` and its links, and "fixed" with its test or
   "marked" at `file:line`.

## Filed from the design repository

Design loads this skill as a plugin of this repository and files with it. What differs there:

- **Skipped**: the known-issue mark and the commit in this repository are Dev's.
- **A security hole** seen from the design side is told to the owner, who passes it to Dev; Design writes it in no
  issue, comment or pull request.
- **A defect of the product** (seen on the owner's stand of Dev's build, or in what the server sends): "Where in
  Vikha" names the screen and the steps. Design names no file of the product; Dev adds the place when taking it.
- **A defect of the drawing a person sees**: type Bug under the epic "Design system", labels `bug` and `product`. It
  may name the design system's part and file.
- **A defect of Design's own checks, hooks or rules**: type Bug under the epic "Process and guards", labels `bug` and
  `guard`.
- **When**: a defect fixed in the same stretch of work gets no card, its commit is the record; one that stays until
  the next stretch is filed the same minute, even when it is not yet clear that it is a defect - the card then says
  what is not established.
- **Status**: a defect starts in Todo; a defect of the drawing stands on the board's Design view.
