# The stack

The owner's and the technical decisions of 8 December 2026, with their reasons. An agent builds towards this and
does not re-open it; a change of stack is a new decision recorded here, with its date and reason. Until VK-16 is
done, the code still runs the old stack (Python server; its PostgreSQL is already the local Supabase's, VK-15): `architecture.md` describes
what is there today, this file what it becomes.

## The decision

| Part                                          | Choice                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language                                      | **TypeScript everywhere**: server, page, MCP, plugin, scripts that ship. Python goes with VK-16.                                                                                                                                                                                                                                                                                                                                     |
| Page                                          | **React 19 + Vite**, a single-page app behind sign-in. The look comes only from the design system (`design.md`), which is a React bundle.                                                                                                                                                                                                                                                                                            |
| Server                                        | **Hono on Node 24 LTS**. The same code runs as functions on Vercel and as a long-running server in Docker.                                                                                                                                                                                                                                                                                                                           |
| Shared code                                   | `packages/domain`: types and rules used by the server, the page and MCP. One definition of every type; the compiler catches drift.                                                                                                                                                                                                                                                                                                   |
| Database                                      | **PostgreSQL through Supabase**: locally the Supabase CLI under OrbStack (VK-15), in the cloud a Supabase project. Queries through **Kysely** (typed SQL, no ORM). The schema is our own numbered SQL migrations.                                                                                                                                                                                                                    |
| Tenancy                                       | **One database for all workspaces**; every table with a workspace's data has `workspace_id`, guarded by row-level security (RLS) and by the use cases. A separate database is a paid option (dedicated hosting, data residency) and the self-hosted case: same code, one workspace.                                                                                                                                                  |
| People sign in                                | **Supabase Auth with Google**. The server checks every token with the Auth server. No passwords of our own.                                                                                                                                                                                                                                                                                                                          |
| Agents sign in (Claude, ChatGPT, Claude Code) | **Supabase Auth's OAuth 2.1 server**. Before VK-5: confirm it supports Client ID Metadata Documents (the preferred registration since MCP 2026-07-28; Dynamic Client Registration is deprecated). If it does not, the fallback is a dedicated authorization server (for example WorkOS AuthKit) in front of the same users.                                                                                                          |
| Rights                                        | Per person, per area, per project, view or edit (`product.md`); enforced in the use cases and again by RLS. The server sends only what a person may see.                                                                                                                                                                                                                                                                             |
| MCP                                           | The official TypeScript SDK, protocol **2026-07-28**: stateless Streamable HTTP at `/mcp` inside the same server (no sessions, so it scales like any endpoint). Every tool is an existing use case, with a title and `readOnlyHint` / `destructiveHint`. Inline UI in chats through the **MCP Apps** extension, drawn with the design system. Long jobs through the **Tasks** extension. No Roots, Sampling or Logging (deprecated). |
| Where agents reach it                         | One MCP server serves all: the **Claude connector** (Claude's directory), the **ChatGPT plugin** (Apps SDK, OpenAI's directory) and a **Claude Code plugin** (its config and skills point at the same server; `plugins/vikha-time` lives beside it).                                                                                                                                                                                 |
| Live updates                                  | **Supabase Realtime**, per workspace channel, under RLS: a change by one person appears for the others without a reload.                                                                                                                                                                                                                                                                                                             |
| Concurrent edits                              | Every editable record has a version; a save on an old version is refused with what changed (optimistic locking), never a silent overwrite.                                                                                                                                                                                                                                                                                           |
| Background jobs                               | **Supabase Queues** (pgmq, a queue in Postgres) for connector syncs (Jira), recurring tasks, imports; triggered by **Vercel Cron** in the cloud and a timer in Docker. Jobs are queued per workspace with limits, so one big workspace never slows the others. The page reads the database, never waits for Jira.                                                                                                                    |
| Validation                                    | **zod** at every boundary (HTTP, MCP, connectors, files).                                                                                                                                                                                                                                                                                                                                                                            |
| Money                                         | `numeric` in Postgres; in code a `Money` value object in integer minor units with its currency. Never a float.                                                                                                                                                                                                                                                                                                                       |
| AI (meetings)                                 | The Claude API with the workspace's own key; the AI proposes, a person confirms (`product.md`).                                                                                                                                                                                                                                                                                                                                      |
| Tests                                         | **Vitest** (unit, integration against the local Supabase, architecture), **Stryker** (mutation), end-to-end on the page later. Rules: `tests.md`.                                                                                                                                                                                                                                                                                    |
| Quality gates                                 | One set for one language: TypeScript strict, ESLint strict + TSDoc (`code-documentation.md`), Prettier, dependency-cruiser, jscpd, fallow, Vitest coverage, Stryker; plus the repository checks (English only, Unicode, catalog, commit gate).                                                                                                                                                                                       |
| Hosting                                       | **Vercel** (page and server functions) + **Supabase**, at codestreamly.com/vikha, the owner first and alone; the owner decides when. **Self-hosting**: Docker compose (server, static page, Supabase self-hosted or any PostgreSQL with Supabase Auth).                                                                                                                                                                              |
| Rust                                          | Not now. If metrics show the need: a separate live-connection service (Axum) after the Linear sync-engine pattern, or job workers. The ports make it a swap of one adapter.                                                                                                                                                                                                                                                          |

## Why

- **One language.** Types and rules are written once for the server, the page, MCP and the design system's
  `index.d.ts`; today they are mirrored by hand between Python and TypeScript. One set of gates instead of two.
  The owner's other product (Beauty Booking) is TypeScript, so its lint rules, test tooling and hooks carry over.
- **The platforms are TypeScript first.** Supabase's main client is supabase-js, Vercel's main runtime is Node, the
  MCP reference SDK is TypeScript, and OpenAI's and Anthropic's guides build MCP servers with it.
- **Hono, not Next.js.** Vikha lives behind sign-in: server rendering and SEO bring nothing, the state is heavy and
  on the client (the chart). Hono keeps our layers as they are, has no framework conventions to leak into the
  domain, runs on Vercel and in one Docker image for self-hosting. A public marketing site, if ever needed, can be a
  separate Next.js app.
- **Supabase.** Postgres (our SQL and migrations carry over), Auth with Google, an OAuth 2.1 server for MCP
  clients, RLS that uses the same user, Realtime and Queues: one system for people, data, rights and live updates.
  Open source, so self-hosting stays possible.
- **Not Rust now.** At 200,000 people (about 10 to 20 thousand online, a few thousand requests a second at peak) the
  limits are the database and the live sync, not the language: stateless servers scale out. Rust wins on cost per
  server and on many open connections; that is where it comes in, later, as a service behind a port. Product
  features (tasks, spaces, meetings, AI) are faster to build in TypeScript now.
- **One database.** Faster and simpler than a database per workspace (one migration run, one backup, one pool);
  isolation is enforced by the database (RLS) and proven by tests.

## Scale plan (200,000 people)

1. Stateless server instances; add more as load grows.
2. Connections through Supabase's pooler (Supavisor) in transaction mode; its client limit grows with the compute
   size, so the compute size is part of capacity planning.
3. An index on `workspace_id` in every workspace table; later, partitioning by workspace and read replicas.
4. Live updates on Supabase Realtime; past its limits, our own sync service (Rust).
5. Heavy jobs in queues, per workspace, with limits.
6. Isolation tests: two workspaces, and nothing of one reaches a person of the other through HTTP, MCP or Realtime.

## Order of work

1. VK-15: local Supabase (the Python server keeps working: it is PostgreSQL).
2. VK-16: the server, page and shared code on the TypeScript stack, money as `Money`, the quality gates moved.
3. Then the product tasks in their order (VK-1 the design system, VK-2 settings, VK-8 sign-in and access with
   Google, VK-5 MCP, the rest), each on the new stack.

## Sources (read 8 December 2026)

- MCP specification 2026-07-28: https://modelcontextprotocol.io/specification/latest/changelog,
  https://blog.modelcontextprotocol.io/posts/2026-07-28/
- Claude connectors directory: https://claude.com/docs/connectors/building/submission
- ChatGPT apps (Apps SDK, MCP): https://openai.com/index/introducing-apps-in-chatgpt/
- Supabase OAuth 2.1 server for MCP: https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- Supavisor limits: https://supabase.com/docs/guides/troubleshooting/supavisor-faq-YyP5tI
- Linear's sync engine: https://linear.app/blog/scaling-the-linear-sync-engine
