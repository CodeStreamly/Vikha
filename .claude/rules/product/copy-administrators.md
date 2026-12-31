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

# Product decision: a copy on a server is run by its administrators

- **A copy on a company's server is the company's.** It has administrators: the person who made its first
  workspace is the first, an administrator names others and takes the role back, and the last one cannot leave before
  naming another. Deleting or handing over a workspace ends nobody's role.
- **Only an administrator manages what the whole copy shares**: the set-up of its Google sign-in, its updates and
  their channel, who else administers it. Everybody else sees the version and the channel, and is told that an
  administrator of this copy does it.
- **Only an administrator makes workspaces there**; everybody else is invited into them. An account in no workspace is
  told to ask for an invitation, never who the administrators are.
- **The role opens no workspace.** An administrator enters one as anybody does, by an invitation. A workspace keeps
  one owner, who leaves only after handing it over (#398); when that owner is gone, an administrator hands the
  workspace to another person, and its history says who did it.
- **A copy on its own machine stays as it is**: every name or account makes a workspace of its own and manages the copy
  (`product/own-copy.md`). On CodeStreamly's hosted Vikha a workspace is made by whoever
  CodeStreamly let in, one by one (VH-812); an invited person enters that workspace with no such request, and what the
  copy shares is CodeStreamly's.
- The server refuses everybody else, whatever the page shows (#472). Until #472 is built the copy's one administrator
  is the account its environment names (a hosted Vikha always names one), else the owner of the workspace it was
  installed with.
