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
- **The person comes from a verified token, never from input.** On the server, the token is checked with the Auth
  server (`getUser`), not only decoded; a token that is merely present proves nothing.
- Sessions are revoked server side (sign out everywhere), never by a token table of our own.
- No passwords stored by us. Sign-in is Google through Supabase Auth; the Google client secret lives only in the
  Supabase configuration, outside git.
- The token never reaches the domain or the page's presentation layer and is never logged.
