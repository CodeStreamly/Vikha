# A defect found is handled in the same answer

Small (a few files, no decision of the owner's), it is fixed now,
test first; bigger, or waiting on the owner, it is marked at the spot (`@knownIssue`, `@refactor`) or becomes a task.
A hook that refuses something it should not is fixed the same way: made simpler, or removed when it misfires again.
Never an offer to fix it: the answer says "fixed" with the proof or "marked" with `file:line`.
Every report to the owner ends with **Noticed along the way**: each defect seen during the work, in the task or
outside it, with what happened to it (fixed with its test, marked at `file:line`, or a new issue `#n`); «nothing»
when there was none. The owner never has to remind anyone of a known defect.
