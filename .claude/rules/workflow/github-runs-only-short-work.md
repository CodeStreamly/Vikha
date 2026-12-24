---
paths:
  - '.github/workflows/**'
---

# GitHub runs by itself only what takes a minute or two

Every check and test runs on the owner's Mac, in the gate (`agents/gate.md`); GitHub repeats none by itself. A
workflow starts by itself (a push, a pull request, a schedule) only when a run takes a minute or two: a message check,
the release, an image, a clean-up. Anything longer starts by hand only (`workflow_dispatch`): the gate on Linux
(`quality.yml`) and the measure of how light a copy is (`footprint.yml`, the last step before a release,
`versioning/who-changes-a-version.md`). A workflow that would repeat a stage of the gate is not added, and a pull
request is gated on the Mac before it reaches `main` (`agents/cloud-sessions.md`).
