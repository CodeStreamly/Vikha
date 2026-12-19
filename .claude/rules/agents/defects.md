# A defect seen is a board issue at once, fixed test first or marked with its number

- **Filed at once** by the skill `create-bug-report`: type Bug, under its area's epic, in the bug form's shape
  (`.github/ISSUE_TEMPLATE/bug.yml`), also one fixed in the same hour. A worker that cannot reach GitHub hands the
  defect back in that shape and the main session files it.
- **A security hole is told privately until its fix is out**: the repository is public, so its details go into a
  draft advisory (`scripts/checks/advisory_draft.py`), and its issue and its mark say only where it is, never how.
- **Fixed now** when it is small (a few files, no decision of the owner's): its test first, red on the defect, then
  the code, the skill `check-a-fix`, and `fix(#n)` with `Closes #n`.
- **Else marked at the spot**: `@knownIssue <category> - <what is wrong> (#n)`, a security hole always
  (`@knownIssue security - <the part that holds it> (#n)`).
- A hook that refuses what it should not is a defect too: made simpler, or removed when it misfires again.
- Never an offer to fix: the answer says "fixed" with its test or "marked" at `file:line` with `#n`. Every report to
  the owner ends with **Noticed along the way**: each defect seen and its issue; «nothing» when there was none.
