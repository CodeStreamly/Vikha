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
  is a card, and a defect seen there is filed (`agents/defects.md`) and left to that session.
- **The card holds the trail.** It goes to the designer as `status` Elicited, and what either side asks, answers or
  decides stands on it in threads (the skill `move-a-task`). Where what Dev builds differs from the card's criteria,
  Dev says so there the same day, so the drawing follows what was built. A design pull request names the card as
  `Design for VH-<n>`; what the card says at the version's release: the skill `take-design-version`, step 4.
- **The two sessions settle their work between themselves**, on the card and by a message. The owner is asked a business
  question only, never to pass a word from one to the other or to say how they work together.
- **A card sent to the designer holds what the drawing needs**: the criteria, who it is for and why,
  what is not done; every answer the server can give, as a state (saved, refused with its fixed kinds, failed, empty,
  loading, partly done), and the limits; which of these answers reach the page as one kind, so that one state is drawn
  for them: «not there» and «not yours to know» first of all (`security/what-a-refusal-tells.md`); who may, per role,
  what the person enters and what the server sets; what an outside service gives and never gives, read in its docs, with
  the day; one invented example of the record in each state; the neighbour cards; the surface and the width it is for.
- **A part that cannot wait** for a version is assembled from the design system's existing parts and marked
  `@knownIssue design - ...` (`code-documentation/design-marks.md`).
