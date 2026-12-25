---
paths:
  - '.github/workflows/**'
---

# GitHub runs by itself only what takes a minute or two

Every check and test runs on the owner's Mac, in the gate (`agents/gate.md`); GitHub repeats none by itself. A
workflow starts by itself (a push, a pull request, a schedule) only when a run takes a minute or two: a message check,
the release, an image, a clean-up. Anything longer has `workflow_dispatch` as its only trigger: the gate on Linux
(`quality.yml`, by hand) and the measure of how light a copy is (`footprint.yml`, by the release command,
`versioning/who-changes-a-version.md`). A workflow that would repeat a stage of the gate is not added, and a pull
request is gated on the Mac before it reaches `main` (`agents/cloud-sessions.md`).
