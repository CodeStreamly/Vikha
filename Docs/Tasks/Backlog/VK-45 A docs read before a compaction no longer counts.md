---
id: VK-45
created: 2026-12-11
needs: []
milestone: Foundation
design: none (a guard of the work itself)
---

# A docs read before a compaction no longer counts

**What.** `session_facts.py migration` lets a migration, a rollback or Claude Code's own files be written once the
session has read Context7 (the `context7` log, kept per session). Two gaps: a read made before a compaction still
counts after it, though the summary no longer holds the page; and the gate watches only Write, Edit and MultiEdit,
so a Bash command that writes a migration (`cat > .../migrations/0012_x.sql`) passes unasked.

**How.** `session_facts.py start` on a compaction (SessionStart `compact`) clears the session's `context7` log; the
migration gate also judges a Bash call whose write targets (`shell_targets.targets`) are a migration, a rollback or
one of Claude Code's own files, with the same answer.

**Done when.** Tests: a read, a compaction, then a migration write is refused; a Bash heredoc into a migration
without a read is refused, with a read it passes; the full gate is green.
