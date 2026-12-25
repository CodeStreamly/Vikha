---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/web/src/**'
---

# An account in no workspace reaches only what is its own

- **A session may be of an account in no workspace**: invited and not joined yet, or taken out of its last one. It is
  the person of a live session whose address its provider vouches for (`application/signIn.ts` → `account`), never a
  name typed on a local copy. Its sign-in stays in the browser with no workspace entered.
- **It is told who it is, and nothing of any workspace.** It gets past `GET /api/session` at the copy's own address
  (403 `no-workspace`), the invitations sent to the address it proves and the accept of one, and signing out
  (`interface/openInvitations.ts`, `interface/signIn.ts`), and, on a copy on its own machine alone, the two routes that
  make a workspace. To every other route it is nobody: 401, at a workspace's own address
  too. A session renewed to learn that is kept, whatever the answer (`interface/passedOn.ts`).
- **A route opened to it is one more line of `test/interface/noWorkspace.test.ts`**, which walks every route the app
  registers; a route that is not there stays closed.
- Its sign-in ends on the start of the copy's own address (`security/sign-in-ends.md`); how it joins:
  `security/invitations.md`.
