---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/server/src/wiring.ts'
  - 'apps/*/web/src/infrastructure/**'
  - 'apps/*/compose.yaml'
  - 'apps/*/.env.example'
---

# Security

Who may call what and see which rows. Today Vikha runs on the owner's Mac only: development at `vikha.local`, a team's copy at its `VIKHA_DOMAIN`,
each the only host name its app answers besides `127.0.0.1` and `localhost` (`ALLOWED_HOSTS`). The
decided path: a local Supabase stack, sign-in through its Auth (Google first, any other way later, named only in the
adapter and the configuration), then the internet on
Vercel plus Supabase at codestreamly.com/vikha, with the owner as the first and only user (`product.md`). The rules below hold now, so nothing has to be redone
for that step.

## Every endpoint

| Every endpoint                  | Do                                                                                                                                                                                                                                                                                                                          | Never                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| knows who calls                 | resolve the person from a verified session; none means 401 (`interface/signIn.ts`). A copy whose every host name is local (its setting, never the request's Host header) lets its one person enter by name (`interface/hosts.ts`, `interface/who.ts`); a copy with no sign-in that answers a public name refuses everything | trust the page, a header the browser sets, or an id in the body |
| validates input at the boundary | parse the body, query and path with a zod schema (`interface/bodies.ts`), a size limit                                                                                                                                                                                                                                      | read a field and cast it                                        |
| scopes by workspace             | the workspace and the person's rights are in the query's `WHERE` (and behind it, row-level security once on Supabase)                                                                                                                                                                                                       | read or write a row by its id alone                             |
| answers                         | only the fields the person may see: money, rates and closed fields only with that right (`product.md`)                                                                                                                                                                                                                      | send a whole row and let the page hide parts                    |
| writes                          | through a use case that records who, when and why                                                                                                                                                                                                                                                                           | a write from the interface layer                                |

## Sessions (Supabase Auth)

- **The session lives in `HttpOnly; Secure; SameSite=Lax` cookies** set by the server; the page never holds a token.
- **Only the team gets in.** A session is kept only for an account signed in through a way the copy offers whose
  verified email is in the copy's team; anyone else's is ended at once (`application/signIn.ts`), and the guard
  re-checks it on every request, on the path as the router matches it (`c.req.path`). The one exception is a copy
  with no workspace: its first person in, by an offered way and a verified email, becomes the owner of a new demo
  workspace (`application/workspace.ts`), and only its team gets in after that. Password sign-up is off in the
  Auth configuration (`supabase/config.jsonc` → `auth.email.enabled`).
- **The person comes from a verified token, never from input.** On the server, the token is checked with the Auth
  server (`getUser`), not only decoded; a token that is merely present proves nothing.
- Sessions are revoked server side (sign out everywhere), never by a token table of our own.
- No passwords stored by us. Sign-in is Google through Supabase Auth; the Google client secret lives only in the
  Supabase configuration, outside git.
- The token never reaches the domain or the page's presentation layer and is never logged.

## Row-level security (Supabase)

- Every table in `public` runs `ENABLE ROW LEVEL SECURITY` in the migration that creates it
  (`server/test/architecture/rowSecurity.test.ts`); `anon` and `authenticated` hold no grant on any of them
  (`test/integration/privileges.test.ts`). The app's role owns the tables and is not held by policies.
- No function or sequence in `public` is open to `PUBLIC`, `anon` or `authenticated`: PostgreSQL grants EXECUTE on a
  new function to every role and Supabase's Data API exposes it, so the app's role creates its functions without
  that grant (its default privileges), and the same test makes one after the migrations and refuses any grant on it.
- Once people sign in through Supabase, a table with workspace data gets a policy per role (`TO authenticated`),
  using `(SELECT auth.uid())` wrapped so it is evaluated once.
- A `SECURITY DEFINER` function sets `search_path = ''`, names every object with its schema, and revokes
  `EXECUTE` from `public, anon`.
- The `service_role` key bypasses every policy: it lives only on the server, never in the page's bundle or a
  variable the browser can read.

## Secrets

- Secrets live outside the repository (`apps/gantt/.env` points at them) and never in git, logs, error messages,
  test fixtures or a task file. `.env.example` lists names only.
- A token the app holds (Jira, Google) is read only where it is used (`infrastructure/`), is never sent to the page,
  and is kept in the database only sealed (AES-256-GCM) with the copy's key, a file outside the database
  (`VIKHA_KEY_FILE`, `/data/workspace.key` by default, made on the first start, owner-readable only): a dump of the
  database holds no token it could give away (`infrastructure/sealing.ts`).
- A secret that reached git is rotated, not only removed.

## The page

- The network only in `infrastructure/`; answers arrive as `unknown` and are narrowed.
- No `innerHTML` and no string-built markup: everything is drawn by the design system.
- Nothing secret in `localStorage`; it holds view settings only.
