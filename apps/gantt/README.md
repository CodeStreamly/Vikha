# Vikha — the chart

A Gantt chart over a workspace's Jira project on the PM's Mac: milestones, the work under them, «Blocks» order, each
person's load, the problems, and the payments. Jira is read only; payments live in the chart's own PostgreSQL (a local Supabase stack), where
the page records money received (with the NBU rate of the day, an author and a comment) and changes a payment's own
terms: its project, title, amount, currency, date by contract (or none agreed) and terms in days. Such a change asks a
reason and adds a line to the payment's history saying what changed from what to what; «Restore» on that line puts back
the values from before it, as a new line. The currency stays while money received is recorded in it.
A line about money received keeps the receipt as it was and as it became (day, amount, currency, invoice, rate), so the
history can be told in the reader's language and not only in the words of whoever made the change.
A payment whose day has passed is «not confirmed» until somebody says, on its window, that the money has not come: only
then is it overdue. Who said it and when is a line of the same history, and so is taking it back
(`server/src/domain/debts.ts`).

**Where it runs:** only on the PM's Mac, in OrbStack, at **https://vikha.local**, the one address to open. The app
answers no other host name: OrbStack's automatic `<service>.vikha-dev.orb.local` names are not addresses of the app
(`web.vikha-dev.orb.local` is the page builder and serves nothing). `127.0.0.1:63200`, bound to this Mac only, is
for scripts and checks. It is never deployed: the plan holds the PM's money. A team's own copy has its own address
(`deploy/README.md`).

## Start it

Development, on the demo studio every new copy opens on (invented; "The demo workspace" below), from the repository
root:

```
cp apps/gantt/.env.example apps/gantt/.env   # once: development's .env points at .workspace/, no company folder
bash scripts/seed.sh                         # the steps below, on an empty database
open https://vikha.local                     # sign in: the first person in gets the demo and owns it
```

`scripts/seed.sh` runs only where `.env` is development's (`VIKHA_TEAM=./.workspace/team`) and Docker is this
machine's, and does, from `apps/gantt`:

```
mkdir -p .secrets && openssl rand -base64 32 | tr -d '\n' > .secrets/db_password   # once: the database password
supabase start --workdir .          # once: the database, local Supabase (it comes back with OrbStack)
bash supabase/app-role.sh           # once per new stack: the app's role `vikha` with that password
docker compose up -d --build
```

**Starting the demo over.** When the database already holds the app's tables, `scripts/seed.sh` shows how many rows
each has and deletes nothing until `replace` is typed. Then it stops the app, writes a dump
(`$VIKHA_BACKUPS/gantt-<date>-<time>-before-seed.dump`), drops everything the role `vikha` owns and the task copies in
the app's volume, and starts the app empty for the next first sign-in. To start the app with its data as it is, use
`docker compose up -d` instead. The dump goes back in four steps from the repository's root: `docker compose -f
apps/gantt/compose.yaml stop`, `supabase db reset --workdir apps/gantt`, `touch` that dump, so it is the newest, and
`bash scripts/restore.sh`.

**A checkout from before the demo** (its `.env` says `VIKHA_TEAM=./seed/team`) still starts with `docker compose up -d`
and keeps its workspace: the database holds the team, the payments and its settings, and the task copy is in the app's
volume. `scripts/seed.sh` and the stage `dev-env` name the lines to change: `VIKHA_TEAM=./.workspace/team` and
`VIKHA_FINANCE=./.workspace/finance`. The old workspace then still opens, until `scripts/seed.sh` replaces it.

**Signing in.** The page opens on the sign-in screen and shows nothing else until somebody signs in. «Sign in with
Google» goes through the local Supabase stack's Auth (`supabase/config.jsonc` → `auth.external.google`; the client's
secret is `VIKHA_GOOGLE_SIGN_IN_SECRET` in `supabase/.env.local`, which git ignores). The server keeps the session in
`HttpOnly` cookies, asks Auth who the person is on every request (so «Sign out» holds at once), takes everything the account gives (the
full name, the photo, whether the email is verified, a company account's domain), and matches the person to the team
by an email the provider has verified. Only the team gets in: an account whose verified email is not in the team, and
which no open invitation is for, is sent back to the sign-in screen with the reason, its session ended at once, and a
session of someone taken off the team opens nothing. In development the first Google account to sign in after
`scripts/seed.sh` owns the demo, in its PM's seat, and every change is recorded as that person's. The
server's settings for sign-in are `VIKHA_SIGN_IN_URL` (Auth as the browser reaches it), `VIKHA_SIGN_IN_SERVER_URL` (as the
server reaches it, if different), `VIKHA_SIGN_IN_KEY` (Auth's publishable key) and `VIKHA_SIGN_IN_WAYS` (`google`), set
in `compose.yaml`; without `VIKHA_SIGN_IN_URL` a copy signs in with the Google client it keeps of its own
(`server/src/infrastructure/google/`), asked for at every request, so keeping, replacing or removing it needs no
restart (`server/src/application/ownSignIn.ts`); keeping none, it has no sign-in and is entered by name. Another client
or none ends every session the one before it gave. A client whose secret the copy's key cannot open is reported and
still counts: nobody signs in anew until it is entered again, and the copy stays closed.

Google answers such a copy at one address, registered with its client: `http://127.0.0.1:<VIKHA_PORT>/auth/back` on its
own machine, `https://<the first public name of ALLOWED_HOSTS>/auth/back` on the internet
(`server/src/domain/copyAddress.ts`). A sign-in started at another of the copy's addresses carries that address in a
signed state good for ten minutes, and the registered one sends Google's answer on to it
(`server/src/application/signInReturns.ts`). An address is somebody's only once they are admitted, and only when Google
answers for it: `@gmail.com`, or a company account (`server/src/infrastructure/google/claims.ts`).

**Setting up a copy's own Google sign-in (#237).** `GET /api/copy/sign-in` says how it stands
(`packages/domain/src/copySignIn.ts`): the client on trial, the one in use, who saved each and when, the address to
register, never a secret. `PUT` there with `{"clientId", "secret", "audience": "company" | "anyone"}` puts a client on
trial, in place of any before it, and asks Google with a made-up code whether it knows the id and the secret: one it
does not know has failed, with Google's sentence. A client on trial signs nobody in, and the one in use goes on as it
was. A null secret keeps the one kept for that very client. `DELETE /api/copy/sign-in/trial` forgets the client on
trial, `DELETE /api/copy/sign-in` the one in use too, which ends its sessions. All four are the copy's owner's alone:
on its own machine the owner of the workspace the request is served from, on a server the owner of the first; each
change is a line in the workspace's history. A copy whose environment names a sign-in server answers them 404
(`server/src/interface/signInSetup.ts`, `server/src/application/signInSetup.ts`).

`GET /auth/trial?page=<page>` tries the client on trial, for the same person: the browser goes to Google with it, comes
back through `/auth/back` and ends on `page` with nothing added to its address, whatever came of it; the page reads
`GET /api/copy/sign-in`. No session begins. Only the browser and the person that began the trial finish it, while they
may still set the sign-in up and the client is still the one saved then; anything else changes nothing. A trial that
passes puts its client in use at once, with who passed and when; one that fails keeps why (`failure`) and leaves the
client in use and its sessions as they are. A person signed in with an account passes with that account alone. One who
entered by a name passes with any, and it becomes their workspace's owner's account (`ownerAccount` in its settings,
`server/src/domain/ownerAddresses.ts`): that workspace is entered by the name and by the account, each as its owner,
also once the client is removed, and also where its team names the account's address already. With no client on trial
whose secret opens, the route answers 409 (`server/src/interface/signInTrial.ts`,
`server/src/application/signInTrial.ts`).

**Each workspace at its own address (#385).** A copy that lists `*.` before a name it also lists
(`ALLOWED_HOSTS=vikha.local,*.vikha.local`, `server/src/domain/copyHosts.ts`) serves each workspace at its address
under that name, `https://acme.vikha.local`, whatever is open elsewhere; the name must reach the copy, with a
certificate. Without the pattern no address is offered and the copy is as before.

- Everything the server answers there is of that workspace (`server/src/interface/places.ts`). Nobody signed in gets
  401; a person not in it 403 `{"error", "reason": "not-a-member"}`, where the page says which account is not in the
  team and offers another; an address no workspace has 404 `{"error", "reason": "no-workspace", "home"}`, where the page
  says there is no workspace and leads to the person's workspaces at `home`
  (`web/src/presentation/noWorkspace.ts`). The page's files and `/health` come at any address.
- The workspace's owner gives it another address in its settings (#387); one that is taken, or cannot be an address, is
  refused beside the field, and the page goes on at the new one from where the person was
  (`web/src/presentation/workspaceMove.ts`). The address it left leads to it, to the same page, until another workspace
  takes it (the table `workspace_former_addresses`, `server/src/infrastructure/database/workspaceAddresses.ts`); an
  agent's connection there works as before. An address made from a name never takes one that was left.
- `GET /api/workspaces` gives each row the `url` it opens at, `PUT /api/session` and `POST /api/workspaces` the `url` of
  the one opened; the field is left out where no address is offered.
- A sign-in at a workspace's own address opens that workspace, however many are the person's.
- The browser's sign-ins are then kept for the copy's name and every name under it
  (`server/src/interface/wideCookies.ts`), so a workspace opens at its address with no new sign-in. A sign-in kept
  before is moved when the copy's own address is next opened. Taking the pattern away again asks everyone to sign in.
- Google still answers at the one registered address, which sends the answer on to the workspace's.
- An agent's credential works at its own workspace's address and at the copy's own, never at another workspace's.

**Picking a workspace after signing in (#388).** A person in one workspace has it open once they are in. One in several,
who signs in or enters by name at the copy's own address and ends on its start, has none opened for them
(`server/src/interface/arriving.ts`): the page shows the list of their workspaces instead of the plan
(`web/src/presentation/pick.ts`, the design system's SignIn given them), each under its account, or under its name on
the copy's own machine, with its icon, address, number of members and the day the person last came in. One picked opens
at the server (`PUT /api/session`), then at its address; a refusal is said above the list. «Create a workspace» opens
the steps below; «Use another account» signs in with Google again, or shows the first visit's screen where a name can be
entered. The list has an address of its own, `/?pick=workspace`, where the only workspace a person has opens at once. A
sign-in that ends on another page, or began on an invitation, opens its workspace as before.

The invitations that wait for a person stand on the list apart from their workspaces, each with who invited them
(`web/src/presentation/waitingInvitations.ts`), and are accepted there without the link. One that waits is enough for
the list to show, whether the person has one workspace or none.

- `GET /api/invitations` answers `{"invitations": [{"workspace": {"id", "name"}, "logo", "by", "email"}]}`: the open ones
  to the address of every account the browser is signed in with. A name proves no address, so it has none.
- `POST /api/invitations/accept-open` with `{"workspace", "email"}` lets that address in, once and only when an account of
  the browser proves it, opens the workspace as a switch does and answers as a switch (`PUT /api/session`); the page
  then asks for the person's name and photo. It is refused as the link is
  (`server/src/interface/openInvitations.ts`).

An account in no workspace is let in to the list alone, and only when an invitation waits for it: its sign-in ends on
the start of the copy's own address, and a route that belongs to a workspace answers it 401. `GET /api/session` answers
it there 403
`{"error", "reason": "no-workspace", "account": {"name", "email"}, "ways", "add"}`
(`server/src/interface/accountInNone.ts`), and `POST /api/sign-out` there ends its session at the server and takes its
cookies, as for anybody signed in. A copy on the internet that holds no workspace at all answers it as it answers
nobody, 401 with `"empty": true`: signing in again makes the copy's first workspace, owned by that account. With no
invitation, as after it is taken out of its last workspace, the list says that it is in none and offers «Use another
account». `add` says whether it may make a workspace: on a copy on its own machine only, where «Create a workspace» is
offered too; on a copy on a server the answer also says `"copyOwner": false`, as to anybody but the copy's owner.

**Entering a copy on its own machine.** On a local copy, one whose every host name (`ALLOWED_HOSTS`) is local
(`localhost`, `127.0.0.1`, `[::1]`, names under `.local`, `.localhost` and `.test`), the first visit asks only for a name:
the person types it and is in; there is no password and nobody is invited, the machine is the lock. With Google
sign-in set up the same screen offers Google beside the name. Each name is a person of its own (#379), the same
whatever its case or spacing, known by an address of its own under `vikha.localhost` (a readable part of the name and
a hash, `server/src/domain/enteredNames.ts`), never told to a person as theirs, so its data stays apart from every other name's as two accounts' do: a
new name owns a workspace of its own, the copy's first when the copy is empty or nobody owns it yet, else a fresh demo
beside the others, and a name is served only the workspaces it is in. The copy keeps every name entered (the table
`entered_names`) and `GET /api/session` lists them, as first spelt, to any browser, signed in or not, on a local copy only.
A name leaves the list when its owner deletes its last workspace; typed again, it gets a new demo.
A Google account is met there as a name is: one that belongs to no workspace of the copy comes in and owns a new one
(`server/src/interface/startAndBack.ts`), so several people, or one with several accounts, share the machine and keep
their data apart. At a workspace's own address, and on a copy that answers any public name, an account nobody added is
refused.
A copy an older version entered by name knew its one person as `owner@vikha.localhost`: the first name entered after
the update takes that address, and with it that workspace. The server keeps the
name in an `HttpOnly` cookie (`server/src/interface/who.ts`: `POST /api/who`; `GET /api/session` names the person and
gives their own rights in the workspace, by which the page offers them their buttons, on the team or off it;
`POST /api/sign-out`, «Sign out» in the person's own menu, forgets them and the first visit asks again). A copy that
answers any public name has no entering by name, whatever host a request names (the Host header is the sender's to
write): `/api/who` answers 404 and the session lists only Google's way, and a copy
without Google sign-in answers there nothing but a refusal (its `/health` apart): a copy on the internet signs in with
Google only (`server/src/interface/hosts.ts`). The screen is the design system's SignIn: the names entered in the copy
so far (`names` in the session's answer) as its list, one picked entering under it and «Create a
workspace» opening the field; with no name yet, its `name` way, and its `google` way beside it when set up
(`web/src/presentation/who.ts`). A Google sign-in refused or cancelled comes back to the field, which shows the reason
once. The cookies are `Secure`, so a browser drops them over `http://`: a page opened there
moves to the same address over `https://` once the copy answers it (`web/src/application/secureAddress.ts`; never on
`localhost` and `127.0.0.1`), and where there is no https, or the browser is Safari on `localhost`, entering says why.

**Who you are in the tracker.** Nobody is added to a copy entered by name, so when its tracker brings people the
person who entered says which of them they are (`server/src/application/trackerMatch.ts`, `GET` and `PUT /api/match`):
asked once right after entering when nobody in the team has their email, skippable («Not me» keeps «nobody», so it
is not asked again), and changed any time from «Who you are in …» in the person's own menu. The chart then names them as
that tracker person, their tasks and load included. It is a match, not a sign-in: it proves nothing and opens nothing;
only the copy's owner sets it, logged in the workspace's history, and an agent does the same with
`read_tracker_match` and `match_tracker_person`. A person signed in with Google is matched by the team's records.

**Switching between workspaces.** The workspace switcher at the top of the side menu lists every workspace this
browser entered, each with the email it is entered with (none for a name typed) and the person's role
there, the open one checked (`GET /api/workspaces`, `server/src/interface/switcher.ts`). Each row also says how many
active `members` the workspace has, the day the person last came in (`lastIn`, `YYYY-MM-DD`, null when none is kept) and,
for one entered by name, that name (`person`); one whose sign-in ran out tells none of its members or days. The day is
kept when a sign-in or a name opens the workspace, at a switch to it, on making or joining it, and when its address is
opened for the first time (the table `workspace_visits`, `server/src/interface/visits.ts`); an open page read again
keeps none. A sign-in started from it and refused
comes back to the open workspace, which says why once. Picking another opens it
(`PUT /api/session`) and the page loads again from it, so nothing of the one before stays on screen; a reload opens
the workspace last picked. A row whose sign-in ran out says so and leads to signing in with Google again. «New
workspace» opens a page of steps (`/?new=workspace`, the design system's WorkspaceSteps,
`web/src/presentation/workspaceSteps.ts`): the company's name with the address made from it, how the
person is seen in it (asked only of one with an account), then the example or an empty start. Only the last step makes the workspace, owned by the person, and opens it without signing out
(`POST /api/workspaces`); leaving before it makes nothing and goes back to the view the person was at. Each workspace
keeps an address of its own, unique in the copy (`server/src/domain/workspaceAddress.ts`): made from its name unless
`POST /api/workspaces` gives one; `GET /api/workspaces/address` says whether one is free, and one taken meanwhile
sends the person back to it. On a copy on a server only the copy's owner makes workspaces (below): anybody else gets 403
from both, «Only the owner of this copy makes a workspace», and nothing is made
(`server/src/interface/makingWorkspaces.ts`). The switcher shows the open workspace's address, where the copy gives it one, and copies
it as a full link (#392); each row shows the workspace's icon, which its settings change with its name (a square
PNG, JPEG or WebP picture, kept with the settings, #387). A pick shows the workspace opening until the page reloads; the page's side is
`web/src/presentation/signedIn.ts` and `web/src/presentation/switcher.ts`.

**Inviting a person.** Whoever may edit the team invites a person by name, e-mail and role (`POST /api/invitations`);
the answer is a link, shown this once, which they send themselves. It works seven days (`INVITED_FOR` in
`server/src/domain/invitation.ts`) and once, only for the address it was made for; inviting the same address again
replaces it, and marking the person as left closes it. The link opens `/invite`, at the workspace's own address where
it has one, with its token in the fragment, so no server or log sees it; the page reads what it opens
(`POST /api/invitations/read`), which the browser then keeps for the sign-in. The person joins by signing in from that
page (`/auth/start/google?page=/invite`) or, signed in already, at once (`POST /api/invitations/accept`), with the role
kept for them in «Team and access» at that moment. A used, replaced or expired link, another address and an address the
account does not prove are refused with a sentence and a fixed reason (`server/src/interface/invitations.ts`,
`startAndBack.ts`). A copy without sign-in has no invitations. `/invite` is the copy's own page (`index.html`), which
takes the token out of its address before it asks the server anything (`web/src/presentation/invitation.ts`). Whoever is
signed in with an account sees the design system's InvitePage: who invites them where, as whom and with which account
they join, another account to take instead, or why the link does not let them in, in their language, and the way back to
their own workspace. Anybody else sees its SignIn with the invitation, and why instead when the link is dead. Whoever joined arrives at `/?new=person`, where the design system's JoinPage
asks how their teammates will see them (`web/src/presentation/firstVisit.ts`), then the workspace opens.

**What others change shows by itself.** An open page follows the server's stream of changes (`GET /api/changes`,
Server-Sent Events), which says only that something this person sees changed. The page then reads the plan as last
built, the settings, the members, the workspace and where problems go again and shows them without a reload; it never
pulls the tracker for it (`web/src/application/changes.ts`, `web/src/application/rereading.ts`). While a window, or the workspace's settings, is open over the page
nothing under it changes: the page catches up once it is closed. When the person's rights change, they leave, or
another workspace is opened in another tab, the page loads again at once. A hidden tab holds no stream and catches up
when shown, so many tabs do not use up the browser's connections. The connected AI clients are the one part shown at
once even while Settings is open: nobody types there, and the person who added a client looks for it. One let in, given
other rights or disconnected is told to those who may edit the settings, nobody else; a client's calls tell nothing, so
«last used» is as of the last read.

**The demo workspace and deleting a workspace.** A copy with no workspace (a new install whose `.env` names no
tracker and no team file, or one whose workspace was deleted) lets in the first person who signs in by a way it
offers with an email the provider has verified. That person becomes the owner of a new workspace «Demo»: an invented
studio (`server/src/infrastructure/demo/`), six people with the PM's seat taken by the newcomer, that started on
1 January 2026: its whole life to today and six months ahead. A new project starts every month or two for an invented
client (names from Faker, seeded per month), its milestones, each blocking the next, and tasks from the pools in
`pools.json`, with hours
logged on working days, an advance and a payment per milestone (some paid late, some in two parts), the studio's tools,
each project's contractor and subscriptions, one referral fee, one person's photo, the people's cards, and everyone's time off with the rush
the week before it. The studio is one fixed timeline: the same day always tells the same story, and a later day only adds to it. Its
tasks come from an invented tracker that lays the timeline out for the day it is read on («Refresh» works); its
payments, money received, procurements and members' access are put in through the same use cases the page and an
agent call, each logged. The demo keeps the day it was caught up to; read on a later day, it gains the payments that
became known, the money received and the procurements booked since, and a member who sees chosen projects gets those
that started meanwhile beside the ones the owner left them, through those use cases; nothing in it is changed or
deleted. A team's own workspace is never caught up. It reads no tracker, team file or calendar. From then
on only the owner, the team and whoever they invite
get in. A copy whose workspace came from `.env` and the team file has no owner until the first member signs in, who
becomes it. A person with the settings' edit right changes in the workspace's settings window its name, the
tracker (site, account, project, priorities page, fields, statuses, a token typed or left as set, kept sealed and
never sent back), the calendar, the time zone, the AI's settings, the automations and where problems go (Vikha's
developers on GitHub by default, the team's https form, the admin's e-mail, or nowhere, which leaves the help menu
only Documentation; a security hole always goes privately to Vikha's developers). Every member's help menu follows
that last choice, whatever their rights: `GET /api/workspace/problems` answers it alone, and while the page could not
read it, it offers no «Report a problem» rather than guess GitHub (`web/src/application/problems.ts`). The page sends
`PUT /api/workspace` with the change and why, the server keeps it with who made it in `workspace_log` and the copy
runs on it at once (the next refresh reads the new tracker, the chart the new time zone). What the copy's `.env` or
team file sets is shown as it runs and refused when a save sets it otherwise; the window says to change it there.
All of it but the automations is the whole workspace's, so only a person who sees every project changes it. A save by one
limited to some projects sets the automations of theirs and leaves the rest as the window shows it
(`server/src/domain/settingsRunning.ts`), no token typed; one that changes anything else is refused whole, 403 «Only a
person who sees every project changes the workspace's settings», and so is their `POST /api/workspace/calendar`, which
begins connecting the team's calendar.
The owner deletes the workspace for good, with every setting, payment, procurement, agent connection and the task
cache, by typing its name in the workspace's settings («Owner and deletion») or on the page `/workspace/delete`
(`web/src/workspaceDeleteMain.ts` mounts the design system's WorkspaceDeletePage; a person who is not the owner is told
whom to ask). Both post `POST /api/workspace/delete` with `{"name": "Demo"}` (the session ends with it, or on a copy
without sign-in the name entered is forgotten). An agent never deletes the workspace: its `delete_workspace` gives or
opens the page with its workspace in the link (`?workspace=<id>`), and the page opens that workspace first. A copy whose
last workspace is deleted is empty and stays empty after a restart or an upgrade, until the next person signs in and
gets a fresh demo; its sign-in screen says so. A person not signed in signs in on the page itself and is
back on it, its workspace still named (`server/src/domain/returnPage.ts` lists the pages a sign-in may end on; any
other address ends on the start). A link to a page of the plan (`/#/project?item=prj:p1`) opens that page after the
sign-in too. The delete page, like the consent window, is
drawn in the viewer's own language and theme, as kept in this browser (`presentation/viewersLook.ts`).
The owner deletes the demo alone in the workspace's settings («Data and backups»), while the workspace still holds it
(`DELETE /api/workspace/example`, `server/src/application/example.ts`): its projects, people, payments and procurements go for good, with the changes made to
them. The workspace with its name, address, owner, settings and AI clients stays, and so does every payment,
procurement and member a person added (such a payment, on a project of the demo, waits off the chart until it is given
another). `GET /api/workspace` says in `example` whether the workspace still holds the demo.
The development copy runs on this demo too (`scripts/seed.sh`, above).

**A person takes their data out as a file.** `GET /api/export` answers the workspace, or one project with
`?project=<id>`, as a JSON file whose shape and version are `WorkspaceExport` in `packages/domain/src/exported.ts`.
Anyone who may see the chart may export; the file holds what the page shows them and nothing more: no money without the
money area, no project they do not see, no email without the people area, and for nobody a token, a key, the calendar, a
sign-in, an invitation or a member's rights. A field added to a record is in no file until
`server/src/interface/exportFile.ts` names it. The page has no control for it yet, and nothing reads a file back (#260).

**An agent** (Claude Code, or any MCP client) works in the copy through `/mcp`: MCP over stateless Streamable HTTP,
with tools over the same use cases as the page (read the plan, the team, the payments, the procurements, a rate
and the updates; refresh the plan, record money received or a procurement, decide about a problem). Two tools wait on a person, never on the agent
alone (`src/interface/agentAsks.ts`): `start_update` asks the person in the client's own form (MCP elicitation) and
starts the update only on their yes, on a copy on a server only when that person is the copy's owner; `delete_workspace`, with the copy's own key, deletes nothing and opens the page
`/workspace/delete` in the person's browser when the client can (elicitation's url mode), else gives its link. A
client that declares no elicitation, which includes every client of the 2025 protocol (the copy serves it one request
at a time), is told to use Settings or the page, and nothing runs. Each question and its answer is a line in the
server's log.

The whole plan is long, so `read_plan` takes filters, each optional: `projects` (id, name, code or a former name), `people` (id), `mine`,
`task` (key), `from` and `to`, `statuses`, `overdue`, `dueBefore`; `read_payments` takes the projects and the period,
`read_costs` those and the owners. They run after the person's rights, and what each keeps is one rule for every
surface (`packages/domain/src/planFilter.ts`). The answer's `filter` says what was applied, how many records were left
out of those the person may see, and what was named and is not known, in the same words whether it does not exist or
the person may not see it. Without a filter each answers with everything. `refresh_plan` answers with the plan, or with `answer: "summary"` in
short: when the tasks were read, how many there are, how many were added, changed or removed, the notes on what could not be placed (`notes`)
and how many problems there are (`problemCount`).
The summary becomes the answer to a call that names none no sooner than two weeks after the release that brings the
choice, so an agent names the one it wants.

The plan's problems (late, blocked too long, no estimate, over the weekly norm, money due and the rest) are found once,
on the server, by the shared domain's rules (`packages/domain/src/problems.ts`): `problems` in the answers of
`/api/plan`, `/api/refresh`, `read_plan` and `refresh_plan` is the same list, and the page's Problems draws it instead
of finding its own (`web/src/application/rules.ts`). They are found in the plan as the person may see it
(`server/src/domain/seenProblems.ts`), by Settings' limits and on the team's day, so neither the list nor its count
tells of what is hidden. A filter does not find them again: it keeps those whose task, payment, project or person and
week it keeps, and `filter.leftOut.problems` says how many it left out. A project Settings runs without end is asked
for no milestone's day and no schedule; a missing charter is told only once the plan holds `charters`, which it does not
while Vikha keeps none. Work that is done or canceled raises nothing about its dates, hours or people. That the rules
agree with the design system's own is a test (`server/test/architecture/problems.test.ts`).

What the team decides about them is kept, each decision with who, when and why, and never written over: a check
switched off, on again or kept, for a project or the whole workspace (`POST /api/problems/checks`, `switch_check`); a
problem that is not one, or taken back (`POST /api/problems`, `dismiss_problem`), which is listed again once the facts
it rested on change; and a mark on a task, a milestone that lives without a date or a task the whole team shares
(`POST /api/problems/marks`, `mark_task`). Whoever may edit the area a problem belongs to decides about it (money for a
payment's, the chart for the rest); a check of the whole workspace also needs the settings area. That check, and a
problem of no single project (a person's week over the norm), are decided about only by one who sees every project;
anybody else is answered 403 «Only a person who sees every project …» and nothing is kept, on the page and through
their agent alike. The plan carries the decisions its reader may see (`checks`, `dismissed`, `marks`;
`server/src/domain/seenDecisions.ts`): the page gets every problem with them and shows those decided about apart, an
agent is told only the ones left to act on (`leftToAct` in `server/src/application/planReading.ts`). The example decides
about a few of its own, and they go with it.

**A person's own name and photo.** What teammates see of a person in a workspace is that person's to change, nobody
else's, the owner included (`PUT /api/profile`, `server/src/interface/profiles.ts`): the name, and a photo the page cut to
its visible square, a PNG, JPEG or WebP of at most 1 MB checked again on the server. They are kept in the workspace by
the address the person signs in with, and put on the plan in place of the name the tracker and the team give
(`server/src/domain/profile.ts`), so every screen, the export and an agent name the person so; their account and the
tracker are never told. The plan carries only the photo's address, `/api/people/<id>/picture` with its version, read by
one who sees the person; an agent and the export get none. Until they choose, their teammates see the photo of the
account they sign in with, by its own address, kept when they open the workspace: somebody only named on the team shows
the first letters of the name, as does one with no photo or who took it away. A photo taken away is gone from the server
at once, and the page puts it back until it is left (`web/src/application/profile.ts`). Both are asked, filled in from the
sign-in, when the person makes a workspace or first joins one, and changed later in «My settings».

**Time off** is kept in Vikha (`time_off`, its history in `time_off_log`; `POST /api/time-off`,
`server/src/interface/timeOff.ts`). A person asks for their own days, or for a few hours of one day, and it waits; one
who may edit time off approves it or declines it with a reason, and what they enter for anybody is approved at once
(`server/src/domain/keepingTimeOff.ts`). Only approved time off takes a person's hours, on the page and for an agent
(`isTaken` in `packages/domain/src/timeOff.ts`), so a change or a withdrawal gives them back. A person always gets their
own whole, as does one who may edit time off with everybody's; a colleague who may look at the time off gets that
somebody is away, on which days and for how many hours, once it is approved (`server/src/domain/seenTimeOff.ts`). A save
over a history that has grown since the page read it is refused. The example has a request waiting, an approved one and a
declined one. The days the team file marks away are read beside the kept ones, without an id.

**The team's calendar** hands its events in (`server/src/domain/takingIn.ts`): each becomes time off once for each person
its title names, or for whoever put it there when it names nobody; one of nobody Vikha knows is left alone. What a
calendar holds when it is first read is approved, so nobody's load changes that day; what comes later waits for a
decision. It is of the kind "other", its title the note, and `source` says that it came from the calendar. Which events
were taken in is kept (`calendars`, `calendar_events`), so one is never taken in twice, declined ones too, and another
calendar or none leaves all the time off as it is. Each repeat of a repeating event is an event of its own.

**A request that still waits follows its event** (`server/src/domain/movedEvents.ts`): moved in the calendar, the
request takes the event's days, hours and title; deleted there, or given to somebody else, the request is withdrawn. Only
a request that came from the calendar follows it: one asked for in Vikha does not, and what was approved, declined or
withdrawn is never changed by the calendar. A title changed alone changes nothing; a request whose days have all passed
is left to whoever decides, since a calendar may stop listing old events. A calendar that could not be read, or an older
reading than the last, moves nothing, and a follow writes nothing back into the calendar. Each step the calendar made
says which it was (`kind` in `time_off_log`: `wasInCalendar`, `cameFromCalendar`, `movedInCalendar`,
`deletedInCalendar`), beside its English summary; a step a person made has none, and no request to the server can set it.

**The team's calendar shows approved time off** (`server/src/domain/shownTimeOff.ts`): Vikha writes an event of whole
days that says who is away, and for how many hours when it is part of a day, never why; it keeps nobody busy and nobody
gets a letter about it. The event is changed with its time off and goes when that is taken back; moved, renamed or
deleted in the calendar, it is written again. An event somebody else put there stays while it says the same as the time
off taken in from it; once it does not, Vikha's own takes its place, unless somebody in it still waits for a decision or
was declined. What ended more than 31 days ago, a person no longer on the chart and the time off of the example are left
out. The calendar is written after each save of time off and each build of the plan (`server/src/application/calendarExchange.ts`),
and nobody waits for it: while it does not answer, or its account may only read it, the settings say how much time off
it lacks (`unwritten`), and the next exchange writes it. A calendar the copy's `.env` sets is only read.

**Connecting the team's calendar** is done in the workspace's settings by one who may edit them, in a copy with a Google
client of its own: a window opens where they choose a Google account and let Vikha in, then they choose one of its
calendars and save (`server/src/interface/teamCalendar.ts`, `web/src/application/teamCalendar.ts`). Nothing is connected
before the save, and what was let in and not saved is forgotten after ten minutes. The account's key is kept sealed with
the workspace's other tokens and never leaves the server. Whoever sees the settings is told which calendar it is, whose
account, when it was last read and how much time off it lacks; the account's other calendars are shown to whoever connected it, who alone chooses
among them. Connecting again puts a new key in place of one that stopped working; disconnecting forgets the key and
keeps all the time off, and the access itself is taken away in the Google account. A calendar the copy's `.env` sets
wins and is changed there.

**A person's card** (`person_cards`, its history in `person_card_log`; `POST /api/people/<id>/card`,
`server/src/interface/cards.ts`) says what they do, how they are reached and their time zone, and the agreement they work
under: its kind, its days and its terms. One who may edit people changes it (`server/src/domain/keepingCards.ts`). Whoever
sees people gets the first part; the agreement leaves the server only to one who sees people and money and to the person
themselves (`server/src/domain/seenCards.ts`), on the page, to an agent and in an exported file alike. Anyone else gets of
a change to it only who made it and when, and a card they save keeps the agreement as it was. **A note on a person**
(`person_notes`, `/api/notes`) is its author's alone, by the address they sign in with: it is on no plan, in no file and
in no agent's answer, and neither the person nor the workspace's owner is told of it
(`server/src/application/personNotes.ts`).

**A person's working week** (`person_cards.weeks`, saved with the card; `server/src/domain/keepingWeeks.ts`) is the hours
of its seven days and the day it counts from, until the next one's; the weeks before it stay as they were. Capacity, load
and time off are counted from it (`packages/domain/src/workingWeek.ts`): a day not worked takes nothing when somebody is
away. Until one is set a person works Monday to Friday, their hours a month from Settings or their weekly norm spread
over those days, eight a day for a person with neither. The weeks go to whoever sees people or the load, and to the
person themselves. In the example one person works four days a week.

**Public holidays** come from the law of each country Vikha knows (Ukraine, Poland, Germany, Great Britain, the United
States), worked out by `server/src/domain/publicHolidays.ts` with no outside service, so a copy with no internet has them
too; a day only a part of a country keeps is left out, and Great Britain's are those of England and Wales. A person has the holidays of their own country from the day it was
set (`person_cards.countries`, saved with the card), else of the workspace's, chosen in its settings
(`workspaces.settings.holidays`) with the listed days it works on and the days off it adds, which count for everyone
(`packages/domain/src/holidays.ts`). Under martial law Ukraine's holidays are working days; its list still names them, and a
workspace that works on them says so in the settings. A holiday on a day the person works is taken from their capacity,
once when they are away too. Whoever sees people, the load or the settings and everyone on the plan is sent the lists;
a client gets only the days the workspace itself is off (`server/src/domain/seenHolidays.ts`). In the example one person
works from Poland.

**Days of leave a year** (`person_cards.leave_days`, saved with the card) are set by one who may edit both people and time
off, from 0 to 366; anyone else's save of the card leaves them as they were. Nothing else is stored: what is used, waits
for a decision and is left in a calendar year follows from the leave kept, each day of it that the person works and that
is no public holiday of theirs, a part of a day as its part (`packages/domain/src/leaveDays.ts`). A request for more than
is left is said to the person and to whoever decides, and may still be sent and approved. The days a year leave the
server only to the person and to one who may edit time off, with the weeks and the holidays they are counted from; the
history of the card says only that they changed. An agent is told the same figures by `read_people`.

Earned value (of the company, projects, a milestone or a task), a milestone's critical path and whether a task is overdue
are the shared domain's too (`packages/domain/src/earnedFigures.ts`, `criticalPath.ts`, `overdue.ts`): the page asks it
for them instead of working them out itself, so a milestone's card shows the figures its problem tells
(`server/test/architecture/earnedValue.test.ts` holds them to the design system's own).

An agent on MCP 2026-07-28 can also follow the plan instead of reading it again and again: the copy offers MCP's
Events extension (`src/interface/agentEvents.ts`, experimental in the SDK), by poll and by push (no webhook). The
events are `milestone.moved` (a milestone's due day moved, from and to, by whom), `milestone.late` (a milestone
passed its due day and is overdue as the page counts it), `payment.received` (money recorded on a payment, on the page or by an agent),
`payment.due` (a payment reached the day it is expected, as the page shows it, with money still owed),
`procurement.added` and `person.over_capacity` (a person's hours in a week from this one to Settings' horizon are over
the share of their norm Settings allows, once per person and week). Each is told once, from the cursor the agent
keeps, and read from what the plan already holds (the tasks' history, the payments' and procurements' logs, the
assignments and worklogs), so nothing new is stored and a restart loses nothing; one that comes to light more than a
week after its day (a tracker pulled late) is not told. A person's load and a payment's expected day are the shared
domain's (`packages/domain/src/load.ts`, `paymentDue.ts`), which the page draws with too
(`web/src/application/rules.ts`), so an agent hears what the page shows. The events follow the plan as the person may see it: no payment or procurement event without the money right,
no one over capacity without the load right. It connects in one step: the client is added with the address
alone and the person allows it in the copy's consent window (below). A client that cannot sign in with OAuth uses the
copy's key instead, which the command `agent-key` issues and says once (a new one replaces the last):

```
docker compose exec gantt node src/main.ts agent-key
claude mcp add --transport http vikha https://vikha.local/mcp --header "Authorization: Bearer <key>"
```

The copy is also an OAuth 2.1 authorization server for `/mcp` (dynamic registration, PKCE, rotating refresh tokens,
`src/interface/oauth.ts` and `consent.ts`), so a client added without the header is sent to the copy's consent window:
`/mcp/authorize` serves the page's `consent.html` (`web/src/consentMain.ts` mounts the design system's ClientConsent),
which shows the client by the name it registered with and who is signed in (a person entered by name with the copy's
host in place of an email), and sends the person back to it after «Allow» or «Cancel».
On a copy with Google sign-in, a person not signed in signs in from the window itself, by name or Google on the copy's own
machine and by Google on the internet, and is back on the same request. `/mcp/authorize` may send the browser on to a
client as it opens, so no sign-in ends on it: Google's ends on `/connect` with the request in its query, the same window
at an address that only shows it, whatever the request says (`server/src/domain/returnPage.ts`). A request whose
`/connect` page is over 2048 characters does not fit the cookie it would wait in
(`packages/domain/src/signInPages.ts`): the window then offers the name alone, or says to sign in first, on the copy's
start, and to open the link again.
The window lists the workspaces the person belongs to, the one open on the page chosen first, and the client works in
the one they allow it in and in no other: its grant and tokens are kept there, so its tools and events answer from that
workspace whichever is open on the page, and deleting it ends them (`agentReach.ts`, `agentWorkspaces.ts`). A client
that should work in two workspaces is allowed twice. An agent key is likewise its own workspace's. The copy's updates
(`read_updates`, `start_update`) are for an agent of any workspace on a copy on its own machine; on a copy on a server
they are for one of its first workspace only, and `start_update` is for a client the copy's owner allowed there: a key
names no person, so it starts none.
Settings → Connections shows the address and the connected clients (`web/src/application/connections.ts`), each by the
name it registered with (at most 200 characters, never checked, so none is shown as a known client) and who allowed it;
the page opens without waiting for them. A refused change says why under its row. Anyone
in the workspace may allow a client: its grant carries the person signed in, and its agent reads and does only what
that person may now (`src/interface/agentReach.ts`): the plan narrowed as the page narrows it for them, every tool
beyond their rights refused, a change to their rights holding from the next call, and their leaving stopping the
client at once, an open event stream included. History says «Agent on behalf of <person>». A grant that names nobody
(`allowedBy` null on `/api/connections`) works with the owner's access on a copy without sign-in, its one person; on a
copy with sign-in it was made before grants carried a person, and it is refused until someone allows the client
again. A client allowed to read only sees every tool and is refused each one that
records. The key stands for its workspace's owner: it works with the owner's access whoever is signed in, and may do
everything there but start an update of a copy on a server. `/api/connections` lists the connected
clients (when connected, last used, rights, who allowed it), changes their rights and disconnects one (`connections.ts`): a change
holds from the client's next call, with the tokens it already has.

A task names the tasks it blocks (`blocks`) and those that block it (`blockedBy`, absent when none does), both from the
tracker's own links and whatever the other task's status. A blocker the plan does not hold is named by its key alone,
only to one who sees every project and the money: the server cannot tell whose it is. The page's task window lists the
blockers that are on the plan; an agent reads them all.

The plan leaves the server as the person asking may see it, on the page and to an agent alike
(`server/src/domain/seen.ts`). One limited to some projects gets the records of those, the people these records name
and themselves; a parent, an epic, a blocked task, a blocker, a payment's milestone or a fee's payment they do not see
is not named. An invoice task is money: without the money area it is not on the plan, nor its hours, its key on another task
or a person only such tasks name; the workspace's own people stay. The plan's own dates count only what is seen: its
history starts with the first of those tasks (today when there is none), and for one limited to some projects the
payments are as of the last change of one of theirs, of no time when none changed. Who is away and when, once approved,
goes to everyone with the time off area; why, and what waits or was declined, only to one who may edit time off and to
the person themselves. Who logged how many hours and when is the load area's: without it a task's hours are one sum on the
first day logged, of nobody (`person` empty), and only the person's own stay as logged.

The shared settings and the automations are narrowed the same way (`server/src/domain/settingsSeen.ts`): one limited to
some projects reads the entries of those (their place in the order, whether they are hidden, the mode of their
deadlines, their automations) and of the people the plan shows them; anybody's hours a month but their own need the
load area. A save by somebody who sees a part of them leaves the rest as it was kept, whatever it sends in its place. An
automation for every project is read by all and changed only by one who sees every project: a save by anybody else that
changes, adds or leaves out one is refused whole, 403. A setting of no project and no person (a check's limit, what a
view shows, the currency) is never taken from their `PUT /api/settings`: it stays as kept when they leave it out, one
not kept yet is not kept from them, and a kept one sent otherwise refuses the save whole, 403; a save over a version
kept no more is told so first, 409.

Until people sign in, a change an agent records names the person of the plan it acts for, as the page's author does,
and its summary starts `Agent:`.

A team's own data never goes through this checkout: its copy runs a released image from `deploy/`
(`deploy/README.md`).

**The database** is the Postgres of a local Supabase stack run by the Supabase CLI under OrbStack
(`supabase/config.jsonc`: project `vikha-dev`, Postgres 17, ports in Vikha's block: API 63221, Postgres 63222, Studio
http://127.0.0.1:63223, mail 63224; storage, edge functions and analytics off). Nothing goes to a cloud project. The
app and the backup connect to the port Postgres publishes on the Mac, `host.docker.internal:63222`, not through the
stack's Docker network, which `supabase start` re-creates (so they keep working across a stop and start), as the role
`vikha`: a login with no superuser, CREATEDB, CREATEROLE or BYPASSRLS, which owns our tables in `public`
and nothing else; Supabase's schemas (auth, storage, ...) stay Supabase's, and our tables get none of the grants
`anon` and `authenticated` get, so the Data API serves none of them. The schema is our migrations
(`supabase/migrations`, made by `supabase migration new`), applied by the app at start; the CLI's own apply and seed are off.
`supabase stop --workdir .` stops the stack and keeps the data. `supabase db reset --workdir apps/gantt` and
`supabase stop --no-backup --workdir apps/gantt` (from the repository's root) wipe it; `bash scripts/seed.sh` then starts the demo again. Development runs on the invented demo only; a team's own
data lives in its install (`deploy/README.md`). Older volumes from before the split (`supabase_db_vikha`, the plain
PostgreSQL 18 volume `vikha_gantt-db`) stay until the owner removes them.

The first open pulls the whole Jira project (a minute or two); after that each open and each «Refresh» pulls only what changed.

A project renamed in Jira stays the same project: Vikha knows it by the id of its option in the «Project» field, which a
rename keeps, so its payments, procurements and access stay on it and the old name joins its former names with the day
Vikha saw the change (`server/src/domain/projects.ts`). Renamed in Jira or in Vikha, a project does not keep an old name
that another project has or had, or that reads as the id of another or as one a former name of another gives; renamed
in Vikha by one who sees only some projects, it keeps only an old name that person could give it by hand; the history
of a change made in Vikha tells the old name either way.
A tracker that gives no such id leaves the name as the only thing a project is known by. A project Jira sends for the
first time, and a task that comes with no id, join the project Jira itself called so or, among those with no id from
Jira, the one that had the name before anyone changed it in Vikha. A name typed in Vikha brings neither.

A payment or a procurement is kept under a project's id. One under the id of a project of the plan stays that project's,
whatever the others are or were called; one under an id no project has is of the only project with a former name that
reads as that id (its Latin letters and digits). A project known by its name alone is kept as one of its own once a
former name of another gives its id, so its records stay its own when no task names it any more.

A project is also renamed in Vikha, given a short code and former names by hand (the project's own window,
`web/src/application/projects.ts`; `POST /api/projects/<id>`, `server/src/domain/changingProjects.ts`), by one who may edit the chart or the workspace's settings and sees the
project: the owner any, a manager those opened to them. The name given in Vikha holds until Jira itself calls the
project something else. Each change is a line of the project's history with who, when and why, and is put back from it;
the history goes only to those who may see the settings or make such a change. A name or a code that another project has
or had is refused. One who does not see every project is also refused a name that reads as the id of another project, as
one a former name of another gives, or as one their project does not have and the name of another now reads as, or
payments or procurements, deleted ones included, are kept under (`server/src/domain/projectClaims.ts`). A payments file
and an agent name a project by its name, code or a former name.

A payment under a name no project has waits off the chart under that name, never placed by a guess from its client,
until someone who may edit the money assigns it; the assignment is a line of the payment's history. Assigned with
`remember`, by one who may also change what the project is called, that name joins the project's former names in the
same step, and the next payment under it goes to the project by itself.

**What the whole copy shares is its owner's.** On a copy on a server (one that answers a public name,
`server/src/interface/hosts.ts`) the copy's owner is the owner of its first workspace, asked of the database at each
request (`server/src/domain/copyOwner.ts`), so a new owner of that workspace is the copy's owner from the next one. Only
they start an update (`POST /api/updates`), ask for new releases now (`POST /api/updates/check`) and change the channel
(`PUT /api/updates/channel`). Everybody else, an administrator of the first workspace and the owner of another one
included, gets 403 with a sentence that names the action, «Only the owner of this copy starts an update», and nothing is
changed. The night updates follow the switch in the first workspace's settings, so there it is the copy's owner's as
well: a save by anyone else that turns it (`PUT /api/settings`) gets 403 and keeps nothing, and one that leaves it as it
is is saved. Who may read `GET /api/updates` does not depend on it. Only the copy's owner makes workspaces there too
(`POST /api/workspaces`, `GET /api/workspaces/address`).

On a copy on a server `GET /api/session` tells everybody but the copy's owner `"copyOwner": false`; the owner's answer
has no such field. The page then offers nothing to do about the updates, no «New workspace» and no «Create a workspace»,
and the address of the steps opens the copy's start.

On a copy on its own machine nobody gets that field, whoever is in makes another workspace, and every workspace manages
the copy: whoever is in one, whichever it is, reads the updates there, and whoever may edit its settings starts an
update, asks for new releases and changes the channel of the one copy; so does an AI client that works in it
(`read_updates`, `start_update`). The commands of whoever runs the server ask nobody.

A workspace with no tracker connected opens on its last plan; an empty one says so and leads to Workspace settings →
Sources (`web/src/presentation/tracker.ts`). The update channel is chosen in Settings on a copy that has the updater.
With the tracker's account set, the server also pulls it every fifteen minutes, and once as it starts when it never has
(a fresh install shows its plan without a «Refresh»), as a job in a
pg-boss queue in the app's own PostgreSQL: a failed pull is tried again up to five times, a minute and then longer
apart, and one that fails every time is reported.
Why the last pull failed is kept with the tasks (`state.json` of the task copy) as a kind of failure, never the tracker's
own words, and leaves on the plan as `sync`, for an agent too: the kind (`failure`), said by the page in the viewer's
language, and the same in an English sentence (`error`, `server/src/domain/pullFailure.ts`). Once the tasks are as old as
the threshold in Settings, GanttApp draws a strip over every screen with their time, their age and that reason; a
workspace with no tracker, and the demo, have no `sync` and no strip.
`docker compose logs -f` shows what was pulled and every payment that could not be placed. Nothing has to stay open:
the containers read the chart's code from this checkout and pick up changes by themselves (the server restarts under
`node --watch`, the page rebuilds under esbuild's watch); `up -d --build` again only when a lock file changes.

What it needs, all on this Mac (`compose.yaml` wires it):

| What                                        | Where it comes from                                                                                                                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Atlassian account (Jira + Confluence, read) | `$VIKHA_SECRETS/confluence.env`, or `ATLASSIAN_EMAIL` / `ATLASSIAN_API_TOKEN` in `apps/gantt/.env`                                                                                                                 |
| Time off calendar (optional)                | the workspace's settings, or `TIME_OFF_ICS_URL` in `apps/gantt/.env`                                                                                                                                               |
| Payments                                    | the local Supabase's Postgres (`supabase_db_vikha-dev`, schema `public`); imported once from `$VIKHA_FINANCE/payments.json`                                                                                        |
| Database password                           | `apps/gantt/.secrets/db_password` (ignored by git): the role `vikha`'s, a Docker secret                                                                                                                            |
| Backups                                     | `$VIKHA_BACKUPS/gantt-<date>.dump` daily and `gantt-<date>-<time>-stop.dump` at every stop (`pg_dump` of `public`), 30 days, in the folder the workspace chose; after a Docker cleaning: `bash scripts/restore.sh` |
| People and norms                            | `$VIKHA_TEAM/config.toml` while it is there (read-only mount), kept in the workspace whenever it changes; the workspace's copy once the file is gone                                                               |
| The workspace's settings and tokens         | the workspace in the database, moved there from `.env` and the account on the first start; tokens sealed with `/data/workspace.key`; a value still set in `.env` wins                                              |

`.env` is ignored by git; `.env.example` lists its keys.

## How it is built

Clean architecture on both sides; the layers are checked by `pnpm run quality` (dependency-cruiser, fallow). The
server and the page share the plan's types and the money rules through `packages/domain` (`@vikha/domain`); money
is integer minor units in code and a decimal only in the database and on the wire.

```
server/                     the server (TypeScript: Hono on Node 26, Kysely, zod)
  src/domain/               plan.ts, items.ts, team.ts, costs.ts, ...: the plan from the sources, pure (no I/O, no clock)
  src/application/          ports.ts (what is needed from outside), refresh.ts (the build), money.ts (import, money
                            received, a payment's terms, procurements), rates.ts (NBU rates), scrub.ts (what a report may hold),
                            updates.ts (the version and the newest release), updating.ts (the updater's run),
                            background.ts (the jobs: the tracker's sync on a schedule), changes.ts (the marks an open
                            page follows), planReading.ts (the plan and its problems as a person reads them),
                            decisions.ts (deciding about the problems), profiles.ts (a person's own name and photo),
                            keptTimeOff.ts (time off asked for, decided on, changed or withdrawn),
                            calendarReading.ts (what the team's calendar holds taken into it), calendarExchange.ts (the
                            calendar read, and made to show the time off), connectedCalendar.ts, calendarConnecting.ts and
                            workspaceCalendar.ts (an account let in to its calendars, one of them connected),
                            personCards.ts (a person's card), personNotes.ts (a member's own notes on people),
                            exporting.ts (the workspace or a project as a file),
                            copyOwner.ts (whether a person is the copy's owner), signInSetup.ts (the copy's own
                            Google sign-in set up: a client on trial, the one in use), signInTrial.ts (the client on
                            trial tried by a sign-in), signInProof.ts (what proves a sign-in's answer)
  src/infrastructure/       atlassian/ (Jira pull into the cache, Confluence), database/ (PostgreSQL through
                            Kysely; jobs.ts, the queues on pg-boss; changes.ts, the changes told by NOTIFY), google/ (a copy's own sign-in),
                            calendar/ (the team's calendar connected, read and written), nbu.ts, files.ts (config.toml, the payments file, version.txt),
                            parse.ts (zod schemas of what comes from outside), registry.ts (released tags),
                            updaterClient.ts (the app's way to the updater), upgradeScript.ts (upgrade.sh)
  src/infrastructure/telemetry/ the only way a report leaves: JSON on stderr, OpenTelemetry when an endpoint is set
  src/interface/            Hono: http.ts (the page, /api/plan, /api/refresh, /health), money.ts (/api/settings,
                            /api/payments/<id>, /api/costs, /api/rates, /api/errors), updates.ts (/api/updates),
                            decisions.ts (/api/problems, its checks and marks: what is decided about the problems),
                            profiles.ts (/api/profile and /api/people/<id>/picture, a person's own name and photo),
                            timeOff.ts (/api/time-off, time off asked for, decided on, changed or withdrawn),
                            cards.ts (/api/people/<id>/card and /api/notes, a person's card and the notes on them),
                            teamCalendar.ts (/api/workspace/calendar and /auth/calendar, the team's calendar connected),
                            changes.ts (/api/changes, the stream that tells an open page something changed),
                            connections.ts (/api/connections, the connected AI clients),
                            invitations.ts (/api/invitations, a person invited by a link and joining with it),
                            openInvitations.ts (the invitations that wait for the browser's accounts, one accepted),
                            exports.ts (/api/export), exportFile.ts (the exported file as it is read),
                            rights.ts (what each route needs), copyOwner.ts (what only the copy's owner may),
                            signInSetup.ts (/api/copy/sign-in, the copy's own Google sign-in set up),
                            signInTrial.ts (/auth/trial, its client tried, and the end of it),
                            updater.ts (the updater's own server), answering.ts (JSON answers, request ids),
                            mcp.ts (/mcp for agents), agentTools.ts, agentPlan.ts, agentRecords.ts, agentDecisions.ts, agentAsks.ts
                            (its tools, those a person confirms last), agentToolSpec.ts, agentAnswers.ts (what they share),
                            agentKey.ts (a workspace's agent key), oauth.ts (the sign-in's discovery, registration
                            and tokens), consent.ts (/mcp/authorize, /connect and the consent window's answers), workspace.ts
                            (/api/workspace, the settings the copy runs on, read and saved with why;
                            /api/workspace/problems, where problems go, for every member;
                            /api/workspace/example, the demo deleted;
                            /workspace/delete and its post), workspaceBodies.ts (a save's body), pages.ts (the page's
                            windows at their own address)
  src/wiring.ts             the composition root: environment -> adapters -> services -> server
  src/commands.ts, main.ts  serve, updater, import-payments, authorize-calendar, agent-key
../../packages/domain/      @vikha/domain: the plan's shapes, Money, SemVer, a person's load, earned value,
                            the critical path and the plan's problems, shared with the page
web/src/                    the page (TypeScript)
  domain/plan.ts            the plan as GanttApp takes it, over the design system's types; version.ts (Settings' version)
  application/              ports.ts, loadPlan.ts (open, refresh), updates.ts (the update button, the reload offer),
                            versionWatch.ts (the server's versions kept up while the page is open),
                            rules.ts (the server's problems and the shared domain's rules, as GanttApp takes them),
                            earnedFigures.ts (its earned value, in the design system's names),
                            changes.ts (following what others change), rereading.ts and again.ts (the page read again after one),
                            problems.ts (where problems go, for every member), decisions.ts (deciding about the problems),
                            projects.ts (what a project is called), savingStores.ts (where what GanttApp saves goes),
                            profile.ts (the viewer's own name and photo, one taken away put back), timeOff.ts (time off),
                            personCards.ts (a person's card), notes.ts (the viewer's notes on people),
                            connections.ts (Settings → Connections), consent.ts (the consent window's Allow and Cancel),
                            signInPage.ts (the page a sign-in ends on), invitation.ts (inviting by a link), invited.ts (what its page shows, joining),
                            waitingInvitations.ts (the invitations that wait for a person, one accepted on the list),
                            workspaceDelete.ts (the workspace's delete), workspaceSetup.ts, setupParts.ts and
                            setupChange.ts (the workspace's settings window: the copy's values, a save sent to the
                            server, the parts the page keeps), setupCalendar.ts (the team's calendar in it),
                            teamCalendar.ts (an account let in to its calendars)
  infrastructure/           httpPlanSource.ts, httpChanges.ts, httpUpdates.ts, httpConnections.ts, httpConsent.ts, httpEntry.ts,
                            httpInvitations.ts, httpWaitingInvitations.ts, httpWorkspace.ts, httpWorkspaceView.ts, httpTeamCalendar.ts, httpProblems.ts, httpKept.ts (what GanttApp
                            saves: httpPayments.ts, httpProjects.ts, httpDecisions.ts, httpTimeOff.ts, httpPersonCards.ts, httpNotes.ts,
                            httpProfile.ts) and workspaceAnswer.ts (the server)
  presentation/ganttPage.ts mounts the design system's GanttApp, savingProps.ts what it saves through; consent.ts mounts ClientConsent; workspaceDelete.ts
                            mounts WorkspaceDeletePage, signInHere.ts the ways in for a person not signed in on either;
                            invitation.ts InvitePage or SignIn at /invite; workspaceSteps.ts mounts WorkspaceSteps; firstVisit.ts JoinPage;
                            pick.ts SignIn with the person's workspaces, waitingInvitations.ts the invitations on it; asides.ts reads
                            those for the pages;
                            noWorkspace.ts NoWorkspacePage; arriving.ts picks the page's screen: no workspace here, an
                            invitation, the list of an account in no workspace, the name, the sign-in, the steps, the first visit,
                            the list or the copy;
                            viewersLook.ts draws those pages in the viewer's language and theme;
                            accountWindow.ts opens the window a calendar's account is chosen in;
                            nothing of their own; watching.ts tells whether the page is shown, its windows, the time
  index.html, main.ts       the page and its composition root
  consent.html, consentMain.ts  the consent window /mcp/authorize and /connect serve, and its composition root
  workspaceDelete.html, workspaceDeleteMain.ts  the workspace's delete /workspace/delete serves, and its root
  calendarBack.html, calendarBackMain.ts  the end of the window a calendar's account is chosen in, /auth/calendar, and its root
  icons/, manifest.webmanifest  the app's icon (favicon, home screen, install) and its link preview image; the server
                            writes the copy's own address into each page where it says %VIKHA_ORIGIN%
design-system/              the Vikha design system, a published version, vendored as is (VERSION.json)
```

Atoms, molecules, organisms, views and tokens are the design system's (`design-system/index.d.ts` lists them). The
page adds no component of its own: ESLint fails any element created outside `presentation/`, and there only
the design system's components are mounted (GanttApp, SignIn, ClientConsent, WorkspaceSteps).

The look is the design system's and nothing else: a change of the design comes from Design as a new version in its
own repository, `CodeStreamly/Vikha-design` (its `CHANGELOG.md` says what each version gives the developer), taken
into `design-system/` unchanged at the version's tag (`.claude/rules/design/`). Anything the build needs from the
design is a task on the board, designed on that task before it is built.

## Errors, logs and reports

- Every request has an id: the caller's `X-Request-Id` when it is safe (`[A-Za-z0-9._-]`, 8 to 64), else a new one;
  it comes back in `X-Request-Id`, and is in every log line (one JSON object per line on stderr) and every report.
- What the caller can fix is a 4xx `{"error": "<readable>"}`; Jira or the NBU failing is a 502 with a readable
  message; anything else is a 500 `{"error": "Something went wrong on the server", "code": "<request id>"}`. No body
  holds a stack trace.
- The unexpected (in a request, in a background job, in the server) goes to the ErrorReporter (`application/ports.ts`),
  scrubbed of money, secrets and emails (`application/scrub.ts`). The page sends what it catches to `/api/errors`.
- Reports are JSON lines on stderr; with `VIKHA_TELEMETRY_ENDPOINT` (an OTLP/HTTP traces URL) or the standard
  `OTEL_EXPORTER_OTLP_ENDPOINT` set, also OpenTelemetry spans (`OTEL_SERVICE_NAME`, vikha by default). Which service
  receives them is that endpoint alone.

## Tests

`pnpm --filter vikha-server test` (domain, use cases, adapters, the HTTP server; the database tests need
`TEST_DATABASE_URL` or the local Supabase's Postgres, and make a throwaway `gantt_test_*` database each) and
`pnpm --filter vikha-web test` (the page) at the root. The quality gates: `Docs/Quality.md`. Test data is invented; the repository holds no client
money, and `scripts/checks/tests/test_repository.py` fails if a payments file or money records get into git.
