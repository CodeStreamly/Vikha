---
name: create-business-requirements
description: Writes an agreed product decision as a Vikha feature issue - why, who it is for, 3 to 7 acceptance criteria in the form "When ..., Vikha ...", what is not done, design and open questions - under its area's epic. Use when the owner agrees a feature or a design record brings one, before any code; also when a feature issue is taken that is not yet in this shape.
argument-hint: '[the feature, in a few words]'
---

# Creating business requirements

A feature is written before it is built, and lightly: the issue holds it, with no separate requirements, design or
task files (`.claude/rules/workflow/tasks.md`). A spec that takes longer to read than the code works against us, so
3 to 7 criteria, never dozens.

Copy this checklist and tick it off:

```
- [ ] 1. The decision is agreed, its source known
- [ ] 2. Not filed already; neighbours noted
- [ ] 3. Business facts asked, if missing
- [ ] 4. Body written from template.md
- [ ] 5. Every criterion is testable
- [ ] 6. Issue created under its epic, #n noted, links set
- [ ] 7. A big feature: its plan in the issue
```

1. **Agreed**: a new task comes only from the owner's decision or a design record (`workflow/tasks.md`); anything
   else is a question to him first, a business question only, in his language, through AskUserQuestion.
2. **Not filed already**: search all issues, open and closed, three ways, as
   [the bug skill's related.md](../create-bug-report/related.md) says. An issue already there is rewritten into this
   shape (`gh issue edit <n> --repo CodeStreamly/Vikha --body-file <file>`), never filed twice; the neighbours go
   under the body's last line `Related: #<m> (<why>)`.
3. **Missing business facts** are asked of the owner before writing; technical choices are decided, not asked (the
   skill `make-a-technical-decision`).
4. **Body**: fill [template.md](template.md) into a file in the scratchpad with the Write tool, every heading kept in
   its order, as the feature form (`.github/ISSUE_TEMPLATE/feature.yml`) writes it; [examples.md](examples.md) shows
   one done well. English, invented names only.
5. **Testable**: each criterion names an event or a state and what Vikha does, so one test can check it and fail
   without it; that test carries its number (`test('AC2: ...')`). A criterion that says "fast", "nice" or "easy" is
   rewritten with what is seen or measured.
6. **Create it**, the command alone in its call, from the repository's root (it runs outside the sandbox only so):

   ```
   gh issue create --repo CodeStreamly/Vikha --type Task --parent <epic> --title "<what a person can do, in plain words>" --body-file <file>
   ```

   The epic: that of the neighbours from step 2, else the open `Epic: <area>`
   (`gh issue list --repo CodeStreamly/Vikha --state open --search "Epic in:title" --limit 50`). The title says what a
   person gets, never how it is built. A feature that waits on another gets its `blocked by`
   (`gh issue edit <n> --add-blocked-by <m>`, the skill `move-a-task`).

7. **A big feature** (several layers or screens, or more than one stage): its plan goes into the issue as a comment
   before code: the stages (`workflow/staged-pull-requests.md`), each with the criteria it closes, and the contract
   between them (what the server answers and takes, the ports one stage gives the other). The contract lands first, as
   code: its shapes in `packages/` (`architecture/surfaces-and-packages.md`) and a test of the server's answer against
   them; then the stages run in parallel, one worker each, split where they touch no common file (the server and the
   page), never by the layers of one app.
