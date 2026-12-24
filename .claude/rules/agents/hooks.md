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
without a green quality run, a migration or its rollback written before Context7 was asked how. Everything else,
including how the agent talks to the owner and keeps its task list, is guidance in these files. Code quality is the
quality stages' job, not a hook's.

The hooks that guard nothing keep the session's memory, since the owner clears the chat and a compaction retells his
words: a new, cleared or compacted session gets back his last words, typed or chosen in a question window, word for
word, and the repository's state read now. None of them ever blocks; what each does is its script's docstring.
