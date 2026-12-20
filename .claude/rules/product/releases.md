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
  promises is not decided yet.
- **An upgrade never breaks a team's copy.** Copies are pushed to stay current (nightly updates, «Update to …» in
  Settings), and what is retired keeps working two weeks after the release that announces it
  (`versioning/compatibility.md`); only a security hole is closed at once.
- **People reach the developers from the page**: a problem goes to a prefilled GitHub issue (or is copied, or sent
  to the workspace's admin), an idea to GitHub Discussions → Ideas, where people vote, a security hole only through
  the private ways of `SECURITY.md`. Nothing is sent without the person seeing it first (#324).
