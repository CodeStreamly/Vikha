# A defect seen is fixed at once, test first; only one left for later is a board issue

- **Fixed now, with no issue**, when it is small (a few files, nothing to decide or draw): its test first, red on the
  defect, then the code, the skill `check-a-fix`, and its own `fix` commit, which is the record. One that already has
  an issue closes it.
- **Left for later: filed** by the skill `create-bug-report` the moment it is seen, one not yet judged a defect too,
  **and marked at the spot**: `@knownIssue <category> - <what is wrong> (#n)`, held to an open issue on the board by
  the stage `known-issues`. A chat and the session's list are never the record.
- **A security hole is told nowhere in public** until its fix is released, fixed now or not: the repository is public
  and users run the last release. The skill puts its details into a private draft advisory, its issue names only that
  advisory, the code carries no mark, and it is fixed first in the queue.
- A hook that refuses what it should not is a defect too: made simpler, or removed when it misfires again.
- Never an offer to fix: the answer says "fixed" with its test, or "marked" at `file:line` with `#n`. Every report to
  the owner ends with **Noticed along the way**: each defect seen and which of the two; «nothing» when there was none.
