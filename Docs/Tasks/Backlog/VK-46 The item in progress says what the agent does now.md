---
id: VK-46
created: 2026-12-11
needs: []
milestone: Foundation
design: none (a guard of the work itself)
---

# The item in progress says what the agent does now

**What.** `task_gate.py` lets a call through while any item of the session list is `in_progress`. One broad item can
then cover a long stretch of unrelated work, and the owner cannot see from the list what the agent is on. Also
`compact_state.py save` (PreCompact) does not look at `agent_id`: a subagent's own compaction fires PreCompact with
the parent's session id and would overwrite the main session's saved words.

**How.** The task gate counts the item in progress only when the session's list changed after the owner's last
message (the prompt time `session_facts.py prompt` keeps) and within the last 15 minutes; otherwise it refuses
with «TaskUpdate or TaskCreate the item for what you do now». `compact_state.py` does nothing for a call with
`agent_id`.

**Done when.** Tests: an item set in progress before the owner's last message, or more than 15 minutes ago, is
refused; one set after it passes; a PreCompact with `agent_id` writes nothing; the full gate is green.
