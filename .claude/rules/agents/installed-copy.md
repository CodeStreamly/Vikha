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
  changed or deleted, and no test account signs in to it. Its database is changed by a release's migrations alone, and
  its keys are entered by the owner. Trials run on `https://vikha-dev.local`.
- Code reaches it by a release only, after the full gate (`agents/gate.md`), and the last step of every release is this
  update, the same day: the released image is deployed, the copy is asked from outside whether it answers as it should,
  its log is read for errors, and what the release fixed is seen on it.
- Before a release that holds a migration its data is saved to a file by the owner: a migration there is gone back over
  only with that file.
