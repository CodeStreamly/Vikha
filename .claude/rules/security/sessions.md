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
  They reach the copy's host, and its workspaces' where it has them (`interface/wideCookies.ts`), never a wider domain.
- **Only the team gets in.** A session is kept only for an account signed in through a way the copy offers whose
  verified email is in the copy's team; anyone else is refused, their session ended (`application/signIn.ts`), and the
  guard re-checks it on every request, on the path as the router matches it (`c.req.path`). Two come in besides, both
  verified, by an offered way: whoever an open invitation names (`security/invitations.md`), and whoever comes while the
  copy holds no workspace. Until they join or make one, also when another made the first, theirs is a session in none,
  told only their own name and address (`security/account-in-none.md`). Password sign-up is off (`auth.email.enabled`).
- **The person comes from a verified token, never from input.** It is checked on every request with the Auth server
  (`getUser`) or, in a copy with its own Google client, against its kept session; merely present, it proves nothing.
- **Sessions end server side.** Supabase Auth keeps its own. A copy with its own client keeps them in
  `sign_in_sessions`: only the token's SHA-256, and signing out deletes the row. No other token table for people.
- **A session that leaves the browser ends at the server too** (`interface/leftSignIns.ts`): replaced by signing in
  again, left with no workspace, past the bound, or kept for every name where the copy gives none; else only reported.
  A dead lone one (`interface/loneSession.ts`) leaves only with `GET /api/session`; until then its page acts as nobody.
- **Google's `sub` is the person** in a copy with its own client: an address known under another `sub` is refused,
  signed in or not (`sign_in_accounts`). It is bound to an address only once the person is admitted; nothing is kept
  of anyone refused. The address counts as theirs only where Google answers for it (`@gmail.com`, or a verified one
  with `hd`) or it is already kept for that `sub`; `email_verified` alone is refused.
- **What sign-in a copy has is read once per request** (`interface/signIns.ts` → `signInOf`) and every guard asks that
  one answer: the client changes while the copy runs. Another client, or none, ends every session the old one gave,
  and a client whose secret cannot be opened is reported and still counts as sign-in: never as a copy without one,
  whose `/api` is open.
- No passwords stored by us. The Google client's secret lives in the Supabase configuration, outside git, or, a copy's
  own, sealed: in `copy_sign_in` in use, in `sign_in_trials` on trial, where a pass begins no session; the server
  never returns it. Where a sign-in's answer goes and which page it ends on: `security/sign-in-ends.md`.
- The token never reaches the domain or the page's presentation layer and is never logged.
