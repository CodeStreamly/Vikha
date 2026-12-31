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

- All workspaces share one database; each table of a workspace's data has `workspace_id`, guarded by row-level security
  and the use cases. A separate database is a paid option (dedicated hosting, data residency) or self-hosting. `.env`
  keeps only what is needed to open the database (database, the key that encrypts secrets, port, hosts); the rest is the
  workspace's settings, set in the app, first by a wizard. An environment value overrides a setting.
- **A workspace is a company**: its projects, people and settings, worked in only at its own address (`acme.vikha.local`
  on a local copy, `acme.<Vikha's own domain>` in the hosted Vikha): the copy's own leads a person there and opens none
  (#709). The owner may change it; the old one leads to the new until another takes it (#385, #387).
- **Making a workspace** asks step by step for the company's name, its address, the person unless their sign-in names
  them, and the first teammates, and ends with a choice: the example (invented data, deleted in one action) or empty
  (#386). Who is new to a copy and may make one meets these steps at once; the last makes it, its maker on its team.
- **A person's own settings are apart from the workspace's**: each has its own menu and its own window (#397).
- **Who owns a copy:** the account its environment names, else whoever makes the first workspace of an empty copy. A
  workspace with no owner yet (from before owners) goes, on a server, to the first of its team who signs in; on its own
  machine, to the first who enters. The owner deletes the whole workspace for good, by its name; nothing brings it back.
- One account can belong to several workspaces: its own (owner) and others' (invited), and moves between them in the
  switcher, never by looking for an address. The owner sees everything.
- **The switcher lists every workspace this browser has entered**, each under its own sign-in (a name on a local
  copy, a Google account), as Slack does; a row whose sign-in ran out leads to signing in again. «Add» there makes a
  new workspace without leaving the address or signing out, owned by the account the person chooses (#767).
- **A role is any name and the rights ticked in it**, by kind of data and by how far each reaches; the name opens
  nothing. The ready roles are a set to start from (#440). Two developers may see different things.
- **What is set for the whole workspace** (its own settings, a check or an automation of all of it) is changed only by a
  person who sees every project; one limited to some changes those projects' own (`product/a-project-sets-its-own.md`).
- **A workspace has several managers, each with their own projects**: a manager renames only the projects opened to
  them, the owner any (#129). One who sees only some projects gives theirs no name that reads as the id of another
  project, or as one payments or procurements are kept under.
- **The server sends only what a person may see.** Hiding in the page is never enough.
