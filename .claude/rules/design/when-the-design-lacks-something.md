---
paths:
  - 'apps/*/web/**'
  - 'apps/*/design-system/**'
---

# What the design lacks is designed first in Vikha-Design by its own session, then built here

- **Never drawn here, never a patch to the vendored bundle.** A screen, a part, a token or a text the page needs is
  made in the design repository (its clone `~/Projects/CodeStreamly/Vikha-Design`), released there as a version, and
  taken here whole (`design/take-every-new-version.md`).
- **Designed first, built after, never both at once.** The owner settles a design change with the design session
  (the local Claude session `vikha-design`, in its own worktree there) until its version is out; then he and Dev
  build it here. Dev opens no stage branch and fixes no tool in that repository: what the page needs from the design
  is a task on the board, and a defect seen there is filed (`agents/defects.md`) and left to that session.
- **The issue holds the trail.** While the design session is running, Dev and it may talk directly; while it is not,
  what it must know is a task on the board. Either way a decision about the work, the owner's included, is a comment
  on its issue, written when it is made: a direct message is never the record. Where what Dev builds differs from the
  issue's criteria, Dev says so in a comment there the same day, so the drawing follows what was built. A design pull
  request names the issue as `Design for CodeStreamly/Vikha#<n>`, never `Closes` and never the issue's
  Development link: either closes the issue when the design merges. At release the design session comments on the
  issue with the version's tag and its pull request, and moves it to Todo; Dev's commit closes it.
- **A card sent to the Design view holds what the drawing needs**, in its issue: the criteria, who it is for and why,
  what is not done; every answer the server can give, as a state (saved, refused with its fixed kinds, failed, empty,
  loading, partly done), and the limits; who may, per role, what the person enters and what the server sets; what an
  outside service gives and never gives, read in its docs, with the day; one invented example of the record in each
  state; the neighbour issues; the surface and the width it is for.
- **A part that cannot wait** for a version is assembled from the design system's existing parts and marked
  `@knownIssue design - ...` (`code-documentation/design-marks.md`).
