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

A third gap: one item can cover an ask of several parts (research, two files, a page), and the gate lets it pass.
At the first call after the owner's message, when the message asks for several things (a list, «and» between
actions) and the list holds one open item made since, the gate tells the agent to split it into the steps the owner
can follow. A tested shape: the prompt hook keeps each owner message's time and length; a message of 600 characters
or more after which at most one item changed refuses the call («split it into numbered items, one per part, in the
order you will do them»); one item whose metadata says `single_step` with the reason passes. A short message counts too: the lines of his
own words (outside `<pasted_content>`) that start like `1)`, `2.` or `- ` are its parts, and at least that many
items must change after it when there are two or more.

**Done when.** Tests: an item set in progress before the owner's last message, or more than 15 minutes ago, is
refused; one set after it passes; «1) docs 2) tasks 3) hook» with one item is refused, with three it passes, and a
list only inside a paste does not count; a PreCompact with `agent_id` writes nothing; the full gate is green.
