# A feature written well

Title: `The owner deletes the workspace for good, typing its name`

### What a person can do

The owner deletes the whole workspace and everything in it, for good, from its settings.

### Why

A workspace's data is the owner's; the owner decides when it goes. Decided in
`.claude/rules/product/workspaces-and-access.md`: "The owner deletes the whole workspace for good, by its name;
nothing brings it back."

### Who and what for

As a workspace owner, I delete the workspace I no longer need, so that none of its plan, money or people stays in
the copy.

### Acceptance criteria

- AC1. When the owner opens the delete page, Vikha names the workspace and asks for its name typed exactly.
- AC2. When the name typed differs from the workspace's, Vikha keeps the delete button off.
- AC3. When the owner confirms with the right name, Vikha deletes every row of that workspace and signs everyone out
  of it.
- AC4. When a member who is not the owner opens the delete page, Vikha refuses with 403 and deletes nothing; every
  reader of this record may know it exists.
- AC5. When the copy has no workspace left, Vikha shows the next person who signs in the steps that make one.

### Not doing

- A way to bring a deleted workspace back: the decision says nothing does.
- Deleting one project instead of the whole workspace: a task of its own if the owner asks for it.

### Design

WorkspaceDeletePage

### Open questions

None.

## The refusal where there is something to hide

The same criterion of a payment, which a member may not know of:

- AC4. When a member who does not see the project asks for a payment of it, Vikha answers as of a payment that is
  not there, and the refusal does not tell them that the payment or the project exists.
