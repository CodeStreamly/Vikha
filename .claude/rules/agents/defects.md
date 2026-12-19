# A defect seen is a board issue at once, fixed test first or marked with its number

- **Filed at once** by the skill `create-bug-report`: type Bug, under its area's epic, in the bug form's shape
  (`.github/ISSUE_TEMPLATE/bug.yml`), also one fixed in the same hour. A worker that cannot reach GitHub hands the
  defect back in that shape and the main session files it.
- **A security hole not fixed yet is told nowhere in public**: the repository is public, so its details go into a
  private draft advisory (`scripts/checks/advisory_draft.py`), its issue names only that advisory, and the code
  carries no mark; it is fixed first in the queue, and its issue gets its full body once the fix is released.
- **Fixed now** when it is small (a few files, no decision of the owner's): its test first, red on the defect, then
  the code, the skill `check-a-fix`, and `fix(#n)` with `Closes #n`.
- **Else marked at the spot**, every defect but a security hole: `@knownIssue <category> - <what is wrong> (#n)`.
  The stage `known-issues` (`scripts/checks/known_issues.py`) refuses a mark with no issue, a closed one, one the
  board lacks and one of the category `security`.
- A hook that refuses what it should not is a defect too: made simpler, or removed when it misfires again.
- Never an offer to fix: the answer says "fixed" with its test or "marked" at `file:line` with `#n`. Every report to
  the owner ends with **Noticed along the way**: each defect seen and its issue; «nothing» when there was none.
