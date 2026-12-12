---
id: VK-55
created: 2026-12-12
needs: []
milestone: Foundation
design: none
---

# A message from another agent is not the owner's ask

**Why.** The task gate counted a worker's report as an ask from the owner. It then refused the next call: "the
owner's last message asks for 8 things". Another agent's report reaches a session as a user prompt, so
`session_facts.py prompt` notes it through `ask_parts.note` (`scripts/checks/ask_parts.py:50`) as if the owner had
written it. The count of 8 matched the eight `- ` lines of the worker's report. An earlier "10 things" came the
same way, from a peer's message. Text inside `<pasted_content>` is already skipped (`read_whole.PASTED`); text
inside an agent's or a peer session's message is not.

**Where it is fixed.** In the shared core's `[tasks]` (`core/hooks/task_gate.py note`), which replaces ours when
the core is turned on, plus our own `ask_parts.note` if ours is still on at that time.

**Done when.**

- A prompt that is only another agent's message (Claude Code's agent-message or cross-session-message wrapper) is
  not noted as the owner's ask. Test first: the eight-bullet report gives no parts.
- The owner's own words in the same prompt still count.
