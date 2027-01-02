---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'ee/**'
  - 'deploy/**'
  - 'Docs/**'
  - 'README.md'
---

# Product decision: releases

- **Vikha is a beta while its version is 0.x**: the Version block in Settings says «beta» until 1.0. What 1.0
  promises beyond the two weeks below is not decided yet.
- **An upgrade never loses a team's data.** Copies are pushed to stay current (nightly updates, «Update to …» in
  Settings). Until 1.0 what has to change is changed at once, and the upgrade file says what a copy must do; from 1.0
  what is retired keeps working two weeks after the release that announces it (`versioning/compatibility.md`).
- **People reach the developers from the page**: a problem goes to a prefilled GitHub issue (or is copied, or sent
  to the workspace's admin), an idea to GitHub Discussions → Ideas, where people vote, a security hole only through
  the private ways of `SECURITY.md`. Nothing is sent without the person seeing it first (#324).
