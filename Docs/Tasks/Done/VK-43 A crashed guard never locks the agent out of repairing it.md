---
id: VK-43
created: 2026-12-11
needs: []
milestone: Foundation
design: none (a guard of the work itself)
---

# A crashed guard never locks the agent out of repairing it

**What.** Fifteen PreToolUse guards in `.claude/settings.json` run with `"onFailure": "block"`, so a guard that
crashes blocks the call. A guard that crashes on import (a half-edited shared module: `calls.py`, `parsing.py`,
`keep_going.py`) blocks every call it covers, Edit and Write included, and the agent cannot repair the file that
broke it: the owner has to run `! git checkout -- <file>` by hand. `task_gate.py` already loads its list reader
inside a try and leaves Read, Edit and Write open when it fails; the other guards do not.

**How.** One small launcher in `scripts/checks/` that imports nothing of the checks, runs the named guard (`runpy`),
and on any crash, its import included, lets through only Read, Edit, Write and MultiEdit of a file under
`scripts/checks/`, and exits 2 with the traceback for everything else. Every PreToolUse guard command goes through
it; `test_settings.py` holds that.

**Done when.** A test puts a guard whose import raises behind the launcher: Edit of `scripts/checks/x.py` passes,
Bash and Edit of any other file are blocked with the traceback; `Docs/Quality.md` → Hooks says how a crashed guard
behaves; the full gate is green.
