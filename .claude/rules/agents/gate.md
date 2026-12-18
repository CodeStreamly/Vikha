# Every stage of the gate is green before a commit

`bash scripts/quality.sh` before every commit; every stage green. Commit messages are Conventional
Commits with the task's issue as scope (`feat(#52): ...`); a `feat`, `fix` or `perf` commit names its board issue in a
footer line (`Refs #<n>`, the last one `Closes #<n>`); checked by `scripts/checks/commit_message.py`
(`bash scripts/setup.sh` installs it as git's `commit-msg` hook). Size limits are errors (code files 250 lines,
functions 40, complexity 8, nesting 3, three parameters; `Docs/Quality.md` → size). A red stage is answered by
fixing the code, not the gate.
