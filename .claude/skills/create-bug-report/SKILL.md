---
name: create-bug-report
description: Files a defect as a Vikha board issue in the bug form's shape (type Bug, under its area's epic) and returns its number for the fix or the known-issue mark; a security hole not fixed yet goes into a private draft advisory first. Use as soon as a defect is seen - in a test, the security review, a live check, a worker's report, a known-issue mark or the owner's words - before fixing or marking it.
argument-hint: '[what is wrong, in a few words]'
---

# Creating a bug report

Every defect is one issue on the board, also one fixed in the same hour (`.claude/rules/agents/defects.md`).

Copy this checklist and tick it off:

```
- [ ] 1. A defect; searched three ways: not filed already, neighbours noted
- [ ] 2. Body written from template.md, neighbours under Related issues
- [ ] 3. Epic picked
- [ ] 4. Issue created (a hole: its advisory first), #n noted, links set
- [ ] 5. Fixed test first, or marked with (#n)
- [ ] 6. Reported with #n and its links
```

1. **A defect, not filed already, and what is near it**: follow [related.md](related.md): check it is a defect,
   search all issues three ways, then decide (a comment on the same one, a regression, or a new issue) and note
   the neighbours to link.
2. **Body**: fill [template.md](template.md) into a file in the scratchpad with the Write tool. Every heading
   stays, in its order, as the bug form (`.github/ISSUE_TEMPLATE/bug.yml`) writes it; [examples.md](examples.md)
   shows three done well. English, invented names only, no secret, token or person's real data.
3. **Epic**: the epic of the neighbours found in step 1; else the open epic of its area, from
   `gh issue list --repo CodeStreamly/Vikha --state open --search "type:Epic" --limit 50`.
4. **Create it**, the command alone in its call, from the repository's root (it runs outside the sandbox only so):

   ```
   gh issue create --repo CodeStreamly/Vikha --type Bug --parent <epic> --title "<the defect, in plain words>" --body-file <file>
   ```

   The title says what is wrong, never the fix. Then set the links [related.md](related.md) names (`blocked by`,
   a sub-issue). A worker in its own worktree cannot reach GitHub: it hands the filled template back in its
   report, and the main session runs this step.

   **A security hole** (someone could read, change or reach what they should not): a small one is fixed now, in
   this turn, test first, and filed in public as any defect once the fix is pushed. One not fixed before the next
   push goes the private way, since the repository is public (`SECURITY.md`):
   1. Its details go to a file in the scratchpad: `# <summary>` on the first line,
      `severity: low|medium|high|critical` on the second, then the template's sections without the form's
      Severity (the last example in [examples.md](examples.md)). Then, alone in its call, from the root:

      ```
      .venv/bin/python scripts/checks/advisory_draft.py <file>
      ```

      It creates a draft advisory only the repository's administrators see and prints its `GHSA-...` id.

   2. The board's issue is created after it, its body the advisory's id and severity only (no steps, no cause),
      titled `Security: <the part that holds it>, details in a private advisory`.
   3. Once the fix is released, the issue gets its full body and the owner is asked, through AskUserQuestion, to
      publish the advisory. An agent never publishes it.

5. **Then, in the same turn**: fixed now (a few files, no owner's decision) - its test first, red on the defect,
   then the code, the commit `fix(#n): ...` with `Closes #n` and the skill `check-a-fix`; not now - the mark at
   the spot, `@knownIssue <category> - <what is wrong> (#n)` (a hole: `@knownIssue security - <the part> (#n)`),
   committed alone as `chore(#n): <what is marked>` with `Refs #n`.
6. **Report it** in the answer's **Noticed along the way**: `#n` and its links, and "fixed" with its test or
   "marked" at `file:line`.
