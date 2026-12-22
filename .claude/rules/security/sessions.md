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

# The session lives in HttpOnly cookies the page never reads

- **The session lives in `HttpOnly; Secure; SameSite=Lax` cookies** set by the server; the page never holds a token.
- **Only the team gets in.** A session is kept only for an account signed in through a way the copy offers whose
  verified email is in the copy's team; anyone else's is ended at once (`application/signIn.ts`), and the guard
  re-checks it on every request, on the path as the router matches it (`c.req.path`). The one exception is a copy
  with no workspace: its first person in, by an offered way and a verified email, becomes the owner of a new demo
  workspace (`application/workspace.ts`), and only its team gets in after that. Password sign-up is off in the
  Auth configuration (`supabase/config.jsonc` → `auth.email.enabled`).
- **The person comes from a verified token, never from input.** The token is checked on every request with the Auth
  server (`getUser`) or, in a copy with its own Google client, against its kept session; a token that is merely
  present proves nothing.
- **Sessions end server side.** Supabase Auth keeps its own. A copy with its own client keeps them in
  `sign_in_sessions`: only the token's SHA-256, and signing out deletes the row. No other token table for people.
- **Google's `sub` is the person** in a copy with its own client: an address known under another `sub` is refused,
  signed in or not (`sign_in_accounts`).
- No passwords stored by us. The Google client's secret lives in the Supabase configuration, outside git, or, a
  copy's own, sealed in `copy_sign_in`; the server never returns it.
- The token never reaches the domain or the page's presentation layer and is never logged.
