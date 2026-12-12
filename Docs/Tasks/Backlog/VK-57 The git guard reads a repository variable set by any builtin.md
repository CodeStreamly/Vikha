---
id: VK-57
created: 2026-12-12
needs: []
milestone: Foundation
design: none
---

# The git guard reads a repository variable set by any builtin

**What is wrong.** `scripts/checks/shell_git.py` tracks the variables that move git to another repository
(`GIT_DIR`, `GIT_WORK_TREE` and the rest of `REPOSITORY`) only through plain assignments, `export`/`declare`-style
setters and `unset`. A builtin that assigns the name it is given (`read GIT_DIR`, `printf -v GIT_DIR ...`,
`mapfile`/`readarray`, `getopts`, `for GIT_DIR in ...`, `let`) is not modelled, so a later git write on the same line
is judged in the wrong repository. Found by the automated security review of 12 Dec 2026.

**Done when.**

- Each of those builtins, naming a `REPOSITORY` variable, makes it unread; a later git write on the line is refused
  as one the hook cannot read.
- A bare `export GIT_DIR` / `declare -x GIT_DIR` with no readable assignment before it counts as unread.
- Fail closed: a `REPOSITORY` name as a word of any other command on the line makes a git write after it unread.
- A test row per builtin in `scripts/checks/tests/`; the gate green; the owner records the guard hashes.
