---
paths:
  - '.github/workflows/**'
---

# GitHub runs by itself only what takes a minute or two

Every check and test runs on the owner's Mac, in the gate (`agents/gate.md`); GitHub repeats none by itself. A
workflow starts by itself (a push, a pull request, a schedule) only when a run takes a minute or two: a message check,
the release, an image, a clean-up. Anything longer has `workflow_dispatch` as its only trigger: the gate on Linux
(`quality.yml`, by hand) and what a release waits for (`footprint.yml`, by the release command,
`versioning/who-changes-a-version.md`): how light a copy is, and the last Stable's data under the new version. A
workflow that would repeat a stage of the gate is not added, and a pull request is gated on the Mac before it reaches
`main` (`agents/cloud-sessions.md`).

`main` requires the check `messages` of the workflow `commits`, which runs only once a commit is on GitHub: the Mac's
push of gated work goes past it, GitHub says so in the push's answer («Bypassed rule violations ... "messages" is
expected»), and that run's result on the pushed commit is read before anything is released from it.
