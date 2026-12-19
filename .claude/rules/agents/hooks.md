---
paths:
  - '.claude/settings.json'
  - '.claude/hooks/**'
  - 'scripts/checks/**'
  - 'scripts/quality.sh'
  - '.githooks/**'
---

# Only a rule that must never be broken is a hook

Only a rule that must never be broken is a hook or a deny rule (Claude Code docs: Best practices →
Enforce the rules that can't have exceptions): a write to the production database, rewriting git history, a commit
without a green quality run, a migration or its rollback written before Context7 was asked how. Everything else, including how the agent talks to the owner and keeps its task list,
is guidance in these files. Code quality is the quality stages' job, not a hook's.

The one hook that guards nothing is the handover: a session started fresh or by `/clear` reads the owner's last
words and the open items of the last session (`scripts/checks/session_handover.py`), since the owner clears the chat.
