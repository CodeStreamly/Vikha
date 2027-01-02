# A working feature goes out with its known bugs, each of them a card

- **A bug holds a release in four cases only**: the feature does not do what its card promises; data is lost or spoiled;
  money is counted wrong; somebody outside a company reaches what is in it.
- **Any other is a card the minute it is seen**, by the skill `create-bug-report`: linked to its feature, with its
  priority, **and marked at the spot**, `@knownIssue <category> - <what is wrong> (VH-n)`, its test expected to
  fail (`tests/known-bugs.md`). A chat is no record.
- **Mended by priority**, most in the bug week (`workflow/tasks.md`), by the skill `check-a-fix`. At once, with no
  card, only a few lines of what is being written, before its gate.
- **A bug in what a person may see or do stands on its card alone**, labelled `Security`, until its fix is released: the
  repository is public. No mark, test, commit or document tells of it.
- A hook that refuses what it should not is a defect too: made simpler, then removed.
- Every report to the owner ends with **Noticed along the way**: each defect seen with its `VH-n`, or «nothing».
