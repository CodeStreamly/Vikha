---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'deploy/**'
  - 'scripts/**'
---

# The owner's hosted copy is production

The copy he works in runs on the internet and holds real data; there is none for his work on this Mac.

- What the owner asks for there is made only through Vikha's own actions (MCP, the terminal), never by pressing on the
  page, which is opened to look; tasks and comments there are written in English. Nothing else in it is created,
  changed or deleted, and no test account signs in to it. Its database is changed by our migrations alone, and its
  keys are entered by the owner. Trials run on `https://vikha-dev.local`.
- Code reaches it from `main` only, after the full gate (`agents/gate.md`), the day it is finished:
  `versioning/the-owners-site.md`.
- Before an update that holds a migration the agent saves everything it holds to a file git does not hold (`save_copy`),
  sees by its size that it is whole, says so, and reads no row of it; refused, it asks the owner for «Save backup». A
  migration there is gone back over only with that file.
