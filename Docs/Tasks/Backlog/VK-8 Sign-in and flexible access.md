---
id: VK-8
created: 2026-12-08
needs: [VK-2, VK-16]
milestone: Workspace and access
design: ask-2026-12-08-workspaces-access (stage B)
---

# Sign-in and flexible access

**What.** Sign-in with Google through Supabase Auth (`Docs/Stack.md`); the server checks every token with the Auth server. Several workspaces per person in one database (`workspace_id` on every workspace table, row-level security); roles as templates and per-person rights by area, project and view/edit; the server sends only what a person may see; invitations by link. Auth.js v5 was considered and set aside: it is built for Next.js and we have no Next.js server. First user: the owner alone.

**Done when.** The owner signs in with Google; a member without the money right gets no money from any endpoint or from Realtime; a test with two workspaces proves nothing of one reaches a person of the other.
