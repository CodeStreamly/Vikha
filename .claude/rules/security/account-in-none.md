---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/web/src/**'
---

# An account or a name in no workspace reaches only what is its own

- **A session may be of an account in no workspace**: invited and not joined yet, taken out of its last one, or new to
  a copy where it may make one. It is the person of a live session whose address its provider vouches for
  (`application/signIn.ts` → `account`). Its sign-in stays in the browser with no workspace entered.
- **On a copy on its own machine it may be of a name too**, one the copy keeps, in a sign-in this copy marked
  (`application/entry.ts` → `standing`): it proves nothing beyond that copy, no address and so no invitation.
- **It is told who it is, and nothing of any workspace.** It gets past `GET /api/session` at the copy's own address
  (403 `no-workspace`), on a copy on its own machine at a workspace's too (#766), the invitations sent to the address
  it proves and the accept of one, and signing out (`interface/openInvitations.ts`, `interface/signIn.ts`), and the
  two routes that make a workspace, only on a copy on its own machine or while a copy on a server holds none at all
  (`interface/accountInNone.ts`). To every other route it is nobody: 401, and never the owner a request without a name
  is on a copy without sign-in; at a workspace's own address on a server all that is left to it is its invitations. A
  session renewed to learn that is kept, whatever the answer (`interface/passedOn.ts`).
- **A route opened to it is one more line of `test/interface/noWorkspace.test.ts`**, which walks every route the app
  registers; a route that is not there stays closed.
- Where its sign-in ends: `security/sign-in-ends.md`; how it joins: `security/invitations.md`.
