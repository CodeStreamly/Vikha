# The direction, in words

The owner's plan of 8 Dec 2026 as prose; the tasks that carry it out, and their state, are on the
[project board](https://github.com/orgs/CodeStreamly/projects/1).

The stack is decided: `Docs/Stack.md` (TypeScript everywhere, Hono, Supabase, MCP 2026-07-28). VK-15 (local
Supabase) and VK-16 (the TypeScript stack) come first.

The repository is private. It is built so that one day it can be opened as an open-source app that anyone deploys
for their own team, choosing where its database lives. The order (the owner's decision of 8 Dec 2026):

1. **Workspaces and settings.** `.env` keeps only what the app needs before it can open its database: where the
   database is (Supabase: local through the Supabase CLI, or a Supabase project; for self-hosting, a self-hosted
   Supabase or any PostgreSQL), the key that encrypts secrets in the database (generated on first start and kept with the data), the port
   and the public address. Everything else belongs to a workspace and is set on its settings screen, first by a
   first-run wizard: create a workspace, connect a task source, pick the project, map its fields, pick the people,
   optionally a time off calendar and a priorities page. Tokens are kept encrypted. A Jira's fields are offered from
   its own list («which field is your project?»), so nobody types `customfield_10044` (today hardcoded with
   `customfield_10015` in `gantt/domain/plan.py`). A value set in the environment still overrides the screen, for
   automated deployments. The first workspace's settings are moved from today's `.env` without retyping.
2. **Sign-in, workspaces per person, flexible access.** Needed as soon as anyone but the owner opens Vikha.
   A person signs in once and may belong to several workspaces: their own (they made it, they are its owner) and
   others' they were invited to (someone else owns those). The owner sees and changes everything. Access is not a
   fixed role: a role (e.g. developer, PM, client) is only a starting template of permissions, and each person's
   permissions can then be changed one by one: per area (tasks, the chart, load, time off, money: payments, P&L,
   rates, budgets; people; settings) and per project (all or chosen ones), with view or edit. Two developers may see
   different things. The **server** sends only what a person may see: hiding a tab is not enough. Invitations are
   links first (no mail server needed), e-mail optional.
3. **Vikha's own tasks.** A board where tasks are created and moved in Vikha itself (first for the owner alone, then
   for a team). A small team can live in Vikha without any tracker; a team can also mix both and move off a tracker
   step by step: read it, move the team, switch the connector off.
   3a. **Task spaces.** Besides the shared project tasks, anyone adds their own space to the side menu; a space has
   members (one for a personal space, several for a shared one such as Finance) and nobody else sees it, the workspace
   owner included: not in counts, search, history, notifications or exports. Links from a space to project tasks are
   seen only by its members. A space can be handed over and handed back. The PM's task list moves here first.
   3b. **Meetings.** Text transcripts (speaker and time per line; Fireflies first, no audio), linked to one or several
   projects, recurring ones as a series; seen by who added them and the participants. An AI with the workspace's own
   key proposes decisions, action items, risks and questions, each linked to its line; a person confirms each one.
   3c. **Team, like an HR system.** Shared fields, closed fields (rate, contract: money right; the person sees their
   own), and notes on a person seen only by their author.
   3d. **Recurring tasks** like Google Calendar; missed repeats do not pile up.
4. **The team gets access**, and with it the decision where Vikha runs: the owner's machine, a company server, or
   Vercel with Supabase.
   **Vikha keeps its own list of people.** It is a separate product from any bot or tool of a company: it never reads
   another project's config. Today the team file is its own `config.toml` (the folder `VIKHA_TEAM` in `.env`); with
   workspaces it moves into the workspace's settings.

**Project knowledge.** Vikha keeps its own knowledge per project: decisions, open questions, risks, agreements,
people and contacts, notes, each with its source (a document, a meeting, a message), when it was taken and who
brought it in. It connects to nobody's knowledge system: an agent reads whatever source is needed and brings the
facts in through the MCP tools (VK-13), checking for an existing record first. Confirmed meeting proposals land
there too. The project page shows it beside the chart and the tasks. A presales funnel (deals by stage, a won deal
becoming a project) may come later.

5. **Connectors.** A task source is a connector behind one port: Jira first (read-only today), then Linear, GitHub
   Issues and others; the calendar the same way.
6. **Open source.** See `Docs/Going-public.md`.
