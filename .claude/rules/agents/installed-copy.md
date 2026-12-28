---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'deploy/**'
  - 'scripts/**'
---

# The owner's installed copy on this Mac is production

The copy Docker runs as the project `vikha` (`https://vikha.local` and every address under it) holds real data.

- What the owner asks for there is made only through Vikha's own actions (MCP, the terminal), never by pressing on the
  page, which is opened to look; tasks and comments there are written in English. Nothing else in it is created,
  changed or deleted, no test account signs in to it, and its `.env` and `secrets/` are never read. Trials run on
  `https://vikha-dev.local`.
- Code reaches it by a release or from the working copy (`.venv/bin/python scripts/checks/try_in_copy.py`, which dumps
  its data first): with the touched packages' tests, `tsc` and `eslint` green, nothing half-done in the tree, and the
  owner told. A change with a migration goes only after the full gate (`agents/gate.md`).
- It never waits for him to ask: a finished piece goes there at once, and the last step of every release is this update,
  since a copy built on this Mac is not replaced by the night update.
