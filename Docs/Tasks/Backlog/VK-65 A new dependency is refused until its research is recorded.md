---
id: VK-65
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# A new dependency is refused until its research is recorded

**Why.** `AGENTS.md` → "A technical decision is researched, then recorded": a library, service or tool is chosen
only after research done now and recorded in `Docs/Stack.md` with its sources and the date they were read. A rule
with no exceptions is enforced by a hook, not only by text (Claude Code docs: Best practices → Enforce the rules
that can't have exceptions).

**What.** Once the shared plugin offers a dependency check:

1. Turn it on in `.claude/agents-core.toml` with `Docs/Stack.md` as the record and Vikha's manifests.
2. Run it as a stage of `scripts/quality.sh`, so a change made outside an agent is caught too.
3. Write a record in `Docs/Stack.md` for every package Vikha's manifests list today, from research done then, not
   from memory.

**Done when.** A new package without a record is refused in Vikha, the stage is green, and the guard review and the
owner's hash record are done (`.claude/rules/workflow.md` → Guard changes).
