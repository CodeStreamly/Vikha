---
id: VK-56
created: 2026-12-12
needs: []
milestone: Foundation
design: none
---

# The question check knows which steps only the owner can take

**Why.** The prompt hook on AskUserQuestion (`.claude/settings.json`, PreToolUse `AskUserQuestion`) refused a
question about approving a weakening. Its reason was that the agent could write `.claude/approved-weakenings.json`
itself. It cannot: `config_guard.py`, `shell_guard.py` and `guarded.PROTECTED` refuse every agent write to that
file, and the guard hashes are recorded only in the owner's own terminal (`guard_manifest.py record`). So a false
refusal pushed the question into a worse shape.

**Done when.**

- The prompt names the owner-only steps: an approval in `approved-weakenings.json`, the guard record, and a
  plugin install that writes `.claude/settings.json`. A question that asks him to run a prepared command for one of
  them passes.
- `Docs/Quality.md` → Hooks says the same.
