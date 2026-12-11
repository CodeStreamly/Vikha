---
id: VK-44
created: 2026-12-11
needs: []
milestone: Foundation
design: none (a guard of the work itself)
---

# A hint left unfixed comes back before the stop

**What.** `memory_hint.py` speaks once, as PostToolUse context on the write of a memory file; a hint passed by in a
long answer is lost. The code hints (`post_lint`) come back through the gate, which a commit cannot skip; the
memory folder lies outside the repository, so nothing asks again.

**How.** A Stop mode of `memory_hint.py`: it runs `hints()` over every file of the project's memory folder and, when
any is left, returns them as Stop `additionalContext` (the conversation goes on, no error), once per state of the
folder (a hash kept per session, as `git_state.py` does). Silent when `stop_hook_active` is set.

**Done when.** A test with a memory folder holding a file without front matter gets the hint at the stop, and a
second stop on the same folder is silent; the Stop entry is in `.claude/settings.json` and `Docs/Quality.md` →
Hooks; the full gate is green.
