---
id: VK-58
created: 2026-12-12
needs: []
milestone: Foundation
design: none
---

# The shell guard reads a quote joined across quoting styles

**What is wrong.** `scripts/checks/shell_guard.py` refused, as a write of the protected path `.`, a command that
only appended to a file outside the repository:

    cd <another repository> && printf '\n## ... the owner'"'"'s words ...\n' >> changelog/<file>.md && tail -2 ...

The `'"'"'` idiom (close a single quote, a double-quoted `'`, open again) is one word to bash. The guard split it
into separate words, and one of them became the target `.`. A false refusal: the agent had to write the file with
another tool.

**Done when.**

- A test row with that exact command shape: the append target is `changelog/<file>.md` in the other repository, and
  the command passes.
- The same shape aimed at a protected file is still refused.
- The gate is green and the owner records the guard hashes.
