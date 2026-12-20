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

# Product decision: workspaces, settings, access

- All workspaces share one database; every table with a workspace's data has `workspace_id`, guarded by row-level
  security and the use cases. A separate database is a paid option (dedicated hosting, data residency) and the
  self-hosted case. `.env` keeps only what is needed before the database opens (database, the
  key that encrypts secrets, port, hosts); everything else is the workspace's settings, set in the app, first by a
  first-run wizard. An environment value still overrides a setting.
- A new install opens on a **demo workspace** filled with the invented seed data, so a newcomer sees how Vikha
  works; they make their own workspace beside it and keep or delete the demo (VK-52).
- **Who owns a copy:** a copy with no workspace (new, or after its workspace was deleted) is claimed by the first
  person who signs in, as the owner of a fresh demo; a workspace with no owner yet (a copy from before owners) is
  owned by the first of its team who signs in. The owner deletes the whole workspace for good, by its name; nothing
  brings it back.
- A person can belong to several workspaces: their own (owner) and others' (invited). The owner sees everything.
- **The switcher lists every workspace this browser has entered**, each under its own sign-in (a name on a local
  copy, a Google account), as Slack does; a row whose sign-in ran out leads to signing in again. «Add» in the
  switcher makes a new empty workspace owned by the person, without signing out.
- Access is **flexible, per person**: a role is only a template; rights are set per area (tasks, chart, load, time
  off, money, people, settings), per project, view or edit. Two developers may see different things.
- **The server sends only what a person may see.** Hiding in the page is never enough.
