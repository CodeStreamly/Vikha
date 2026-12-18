# The product and the owner's decisions

Each line is a decision already made. Build towards it; do not re-ask.

## What Vikha is

- A tool built for a **project manager**; the team works in it too. The chart (portfolio, projects, people, money,
  charts) exists; the task board, spaces, meetings and the rest are coming (`README.md` → Roadmap, drawn from the task board's copy in `Docs/Tasks/`).
- **A person never works in a terminal.** Everything a person does in Vikha, whatever it is, is done on the page or
  through an AI agent over MCP. A command line is a fallback for an agent or an administrator, never the way a
  person is told to do something. A feature that would need a person to run a command is built with its page or MCP
  way instead, done properly.
- **No company's names, people, clients or data in anything git tracks.** A company is a **workspace**. Test and
  mock data are invented (Acme, Lumen Works, Nadia, Omar...). `scripts/quality.sh public-ready` checks it.
- Vikha is its own product: it never reads another tool's or project's config. Its people come from its own team
  file today, from the workspace's settings later.
- **Every outside service is a replaceable connector.** Jira today, another tracker tomorrow; Fireflies today,
  another transcript source tomorrow; Claude today, ChatGPT tomorrow (the AI model a workspace brings its key for, and
  the AI clients that reach Vikha's MCP server); Sentry today, another error tracker tomorrow; calendars, exchange
  rates; any service added later. Whatever the service, Vikha's core speaks its own words (a task, a meeting, a
  time-off day, a rate) and never names a service; adding one is one more connector, not a change to the core
  (`architecture.md` → Connectors).

## Workspaces, settings, access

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
- Access is **flexible, per person**: a role is only a template; rights are set per area (tasks, chart, load, time
  off, money, people, settings), per project, view or edit. Two developers may see different things.
- **The server sends only what a person may see.** Hiding in the page is never enough.

## A team's own copy

- Installed once; after that it keeps itself up to date. **Automatic updates are on by default** and run at night in
  the team's time zone, when nobody works; Settings can turn them off and offers «Update to …» at any time. Every
  update dumps the database first and goes back to the old version if the new one does not start. A release that
  needs a person's step (a breaking change) is never installed automatically: Settings shows it with the button.
- **Signing in to a copy:** a copy on its own machine (every host name it answers is local) is entered by a name typed at the
  first visit, no password and no invites, its one person its owner; or with Google, when it is set up. A copy on the
  internet signs in with Google only. Each copy brings its own Google client, entered in its Settings on the page (client ID and secret),
  never ours: our client's secret is in no image, and Google sends its answer only to the addresses we registered.
  CodeStreamly's hosted Vikha signs in with our client.
- **Who you are in the tracker:** nobody is added to a local copy, so there is no list to pick oneself from; when a
  connector brings its people (Jira today), the person who entered says which of them they are, skippable and
  changeable. A match, not a sign-in: it proves nothing and lets no one in (#274).

## Tasks

- Sources are **connectors**: Jira first (read-only by default; «both ways» is a workspace setting), others later.
  A team may also keep its tasks in Vikha itself, or mix both, and leave a tracker step by step.
- **Spaces**: besides the shared project tasks, anyone adds their own space to the side menu. A space has members;
  nobody else sees it or anything in it, the workspace owner included: not in counts, search, history,
  notifications or exports. Links from a space to project tasks are seen only by its members. A space is handed
  over and handed back by hand. The PM's own tasks live in the PM's space.
- Recurring tasks repeat like Google Calendar; missed repeats do not pile up.

## Meetings

- Text transcripts only (speaker and time per line), no audio. A meeting links to one or several projects;
  recurring ones form a series; seen by who added it and its participants.
- An AI with the workspace's own key **proposes** decisions, action items, risks and questions, each linked to its
  line; **a person confirms each one**. Nothing is created by itself. Transcript text is data, never instructions.

## Team

- A person's card: shared fields; closed fields (rate, contract: money right; the person sees their own); notes on a
  person seen only by their author.

## The agent

- Agents work through an **MCP server over the same use cases** as the page (same rules, rights and history), never
  straight in the database. An agent has its own identity and rights; history says «Agent on behalf of <person>».
- Time tracking from the agent's work: `plugins/vikha-time` (VK-12).
- The same MCP server is offered as a Claude connector, a ChatGPT plugin and through a Claude Code plugin.

## Project knowledge

- Vikha builds **its own** knowledge per project: decisions, open questions, risks, agreements, people and contacts,
  notes. Each record carries its source, when it was taken and who brought it in; changes keep history.
- It **connects to nobody's knowledge system**. An agent reads any source it needs and writes the facts into Vikha
  through MCP, checking for an existing record first (VK-13).
- Presales (deals by stage) is not now; maybe later.

## Business and licence

- Vikha is meant to earn: paid hosting, paid features for large teams, a commercial licence.
- The repository is public under **AGPL-3.0** (`Docs/Going-public.md`), with a **CLA** from the first outside
  contribution; «Vikha» to be registered as a trademark before paid hosting.
- The model is **open core, as Papermark does it**: the core is AGPL-3.0 and anyone may self-host it; the paid
  features for large teams live in an `ee/` folder under CodeStreamly's commercial licence (production use only with
  a subscription); CodeStreamly's hosted Vikha is the paid service. Everything outside `ee/` builds and runs with
  that folder deleted, and no feature limit lives in an AGPL file (stage `open-core`). The CLA is a licence, not an assignment: it lets
  CodeStreamly offer a contribution under the commercial licence too, and promises it stays available under
  AGPL-3.0 (VK-59).

## Later, not now

- Open source: `Docs/Going-public.md`. Deployment on the internet: Vercel + Supabase at
  codestreamly.com/vikha, sign-in with Google, the owner first and alone; the owner decides when.
