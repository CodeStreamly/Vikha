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

# Product decision: a copy on a server has one owner

- **A copy on a company's server is the company's.** Its owner is the owner of the workspace it was installed with;
  when that workspace is handed over, its new owner is the copy's owner.
- **Only the copy's owner manages what the whole copy shares**: the set-up of its Google sign-in, its updates and
  their channel. Everybody else sees the version and the channel, and is told that the owner of this copy does it. An
  administrator of that first workspace is not the copy's owner.
- **Only the copy's owner makes workspaces there**; everybody else is invited into them. An account in no workspace is
  told to ask for an invitation, never who the owner is.
- **A copy on its own machine stays as it is**: every name or account has a workspace of its own and manages the copy
  (`product/own-copy.md`). On CodeStreamly's hosted Vikha anyone makes a workspace, and what the copy shares is
  CodeStreamly's.
- The server refuses everybody else, whatever the page shows (#472).
