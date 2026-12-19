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
- AC4. When a member who is not the owner opens the delete page, Vikha refuses with 403 and deletes nothing.
- AC5. When the copy has no workspace left, Vikha opens on a fresh demo for the next person who signs in.

### Not doing

- A way to bring a deleted workspace back: the decision says nothing does.
- Deleting one project instead of the whole workspace: a task of its own if the owner asks for it.

### Design

WorkspaceDeletePage, `project/dialogs/ask-2026-12-18-workspace-delete.json`

### Open questions

None.
