---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/server/src/domain/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/web/src/**'
---

# An invitation lets in one proven address, once

- **The link's token is never in an address a server reads, a log or a report**: it is the link's fragment
  (`domain/invitation.ts` → `invitationLink`, the only place a link is made), goes to the server in a body, waits for
  the sign-in in an `HttpOnly` cookie, and is kept only as its SHA-256. The page takes it out of its address before it
  asks anything, and keeps it nowhere.
- **Holding the link proves nothing.** Whoever joins has signed in by a way the copy offers, with the invited address
  verified; a name typed on a local copy is no proof.
- **The proven address joins without the link too**: signed in, a person finds the invitations to the addresses their
  live sessions prove and accepts one (`interface/openInvitations.ts`). The request only chooses among those
  addresses; one no session of the browser proves is refused, and nothing is used up.
- **Joining is a POST or a finished sign-in, never a GET that opens the link**: a mail scanner that opens it uses
  nothing up.
- **An invitation is used up in the transaction that lets its member in**, under a lock on the member's row, so of two
  at once one gets in; a session the link began for the other is ended, and one who accepted from their list stays
  signed in, refused.
- The role is the invited member's row, never the link's: what is set before they join is what they join with.
