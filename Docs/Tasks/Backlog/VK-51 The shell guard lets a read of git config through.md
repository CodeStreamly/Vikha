---
id: VK-51
created: 2026-12-12
needs: []
milestone: Foundation
design: none (a guard of the work itself)
---

# The shell guard lets a read of git config through

**What.** The shell guard (`scripts/checks/shell_guard.py`) refuses two commands that only read:

- `git -C <repo> config --get-regexp credential` is refused as «a git command the hook cannot read (an alias or a
  config set on the line)»;
- `for d in a b; do [ -d "$d/.git" ] && { git -C "$d" config --local --get-regexp credential; }; done` is refused
  because «`{` is a word the hook cannot read».

A false refusal sends the agent to a scratchpad script, which the guard sees less of than the command it refused.

**How.** Test first in `scripts/checks/tests/test_shell_guard.py`: `git config` with only read options (`--get`,
`--get-all`, `--get-regexp`, `--list`, `--show-origin`) is read-only and allowed; a `git config` that sets a value or
names an alias is still refused. A `{ ...; }` group is read like a subshell, word by word, not refused as an unknown
word.

**Done when.** Both commands above pass; `git config core.hooksPath x`, `git -c alias.x=... x` and a group that
writes a protected file are still refused; the full gate is green.
