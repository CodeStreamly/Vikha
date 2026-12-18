---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# No duplicated or dead code passes the gate

- jscpd (exact, renamed, similar, semantic; code and tests), fallow (dead code, unused exports and dependencies,
  near clones, layers). Zero allowed. Shared code goes to `packages/` when two apps need it.
- Each jscpd stage first proves jscpd reads every file its config covers (`scripts/checks/jscpd_files.py`): a
  file it drops would otherwise pass as clean.
