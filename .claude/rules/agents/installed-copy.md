---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'deploy/**'
  - 'scripts/**'
---

# The owner's installed copy on this Mac is production

The copy Docker runs as the project `vikha` (`https://vikha.local` and every address under it) holds real data.

- Nothing in it is created, changed or deleted by hand, no test account signs in to it, and its `.env` and `secrets/`
  are never read, unless the owner asks for that very thing. Trials run on `https://vikha-dev.local`.
- Code reaches it by a release or from the working copy (`.venv/bin/python scripts/checks/try_in_copy.py`, which dumps
  its data first): with the touched packages' tests, `tsc` and `eslint` green, nothing half-done in the tree, and the
  owner told. A change with a migration goes only after the full gate (`agents/gate.md`).
