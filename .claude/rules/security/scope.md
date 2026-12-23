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

# The security rules hold now, so the step to the internet needs no rework

Who may call what and see which rows. Today Vikha runs on the owner's Mac only: development at `vikha.local`, a team's copy at its `VIKHA_DOMAIN`,
each the only host name its app answers besides `127.0.0.1` and `localhost` (`ALLOWED_HOSTS`), with one label under it
per workspace where that setting lists `*.` before the name (`domain/copyHosts.ts`), never any other name. The
decided path: a local Supabase stack, sign-in through its Auth (Google first, any other way later, named only in the
adapter and the configuration; a team's copy has no Auth server and asks Google itself with its own client,
`security/sessions.md`), then the internet on
Vercel plus Supabase on Vikha's own domain (`product/later-not-now.md`), with the owner as the first and only user (`product/`). The rules in `security/` hold now, so nothing has to be redone
for that step.
