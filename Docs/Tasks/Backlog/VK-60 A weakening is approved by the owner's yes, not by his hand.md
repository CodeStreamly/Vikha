---
id: VK-60
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# A weakening is approved by the owner's yes, not by his hand

**What is wrong.** A weakened gate passes today only through an entry the owner writes by hand in
`.claude/approved-weakenings.json` (`config_guard.py`, `content_guard.py`, `shell_guard.py`, `CLAUDE.md`,
`.claude/rules/errors.md`). The owner does not edit files: he answers yes or no, or runs at most one command, and the
agent does the rest. An agent that met such a refusal asked him to paste six JSON entries into that file.

**Done when.**

- The shared core gets a recorder for approvals, like `guard_manifest.py record-asked`: on the owner's yes to an
  AskUserQuestion that names each weakening exactly as `config_guard.py` prints it and what starts to pass, the agent
  runs one command that writes those entries; `own_config.py` lets it through once for that answer and refuses it
  otherwise.
- `config_guard.py`, `content_guard.py` and `shell_guard.py` name that path in their refusals instead of "by hand".
- `CLAUDE.md`, `.claude/rules/errors.md`, `.claude/rules/workflow.md` and `scripts/checks/guarded.py` say the same.
- A test row for the yes, a missing yes, a yes to another question and an entry the question did not name; the gate
  green; the owner records the guard hashes.
