# Install Vikha

Written for an AI agent (Claude Code, Codex, Cursor...) that installs Vikha for a person; a person who installs by
hand runs the same line. Vikha is a planning tool for a project manager and the team: milestones, the work
under them, each person's load, problems and payments, over the team's Jira.

What you end with: a copy of Vikha running in Docker on this machine, in a folder of its own, open in the browser.

## Rules for the agent

- **Run the one line under [Install](#install), and ask nothing first.** It asks nothing either. When it stops, it says
  why and names the option that settles it: ask the person that one thing, then run the line again with the option.
- **Take nothing else.** Clone no repository, and look into no folder but the copy's own. An old copy is brought back
  only when the person says so and names its folder; never search for one.
- **Leave the company to the page.** Its name and its address are typed by the person in the browser: ask for neither.
- **Install only.** Ask nothing about the tracker, its account or the team: the person sets them on the page. The
  sections under [Only when the person asks](#only-when-the-person-asks) are for a person who asks for them here.
- **Never type a secret.** The person enters every token and password themselves: the Atlassian API token, the
  password of any account. You tell them which file or prompt and wait. Never print a secret, never put one
  in a command line or in a chat message.

## Install

The machine needs Docker with compose, running (OrbStack, Docker Desktop or Docker Engine), and `curl`, `tar` and
`openssl`; the line says which one is missing. macOS or Linux, no root:

```sh
curl -fsSL -o install-vikha.sh https://github.com/codestreamly/vikha/releases/latest/download/install-vikha.sh && bash install-vikha.sh
```

It downloads the newest release's installer into the folder it is run in (`install-vikha.sh`), then runs it: the copy
goes into `~/vikha`, is started and opened in the browser. The first start downloads the images and takes a few minutes. Expected: exit code 0
and the last line `Vikha is running. Open <address>`. Tell the person that address and end there: the page asks for the
company's name and address, and everything else (signing in, the tracker, the team, connecting an agent) is done there
too.

Run again, the line installs nothing a second time: it starts the copy if it is stopped and opens it. Another company
needs no second install: «Create a workspace» on the page makes it.

**Options**, written at the end of the line, after `install-vikha.sh`, each only when the person asked for it or the installer stopped for it:

| Option              | What it sets                                         | Default                                       |
| ------------------- | ---------------------------------------------------- | --------------------------------------------- |
| `--folder <folder>` | the copy's folder                                    | `~/vikha`                                     |
| `--port <port>`     | the port on this machine                             | `63300`, or the next free one, which it names |
| `--address <name>`  | the copy's own address, a `.local` name              | `vikha.local`                                 |
| `--name <name>`     | the name Docker keeps the copy's data under          | `vikha`                                       |
| `--from <folder>`   | an [old copy](#bring-back-an-old-copy) to bring back | none: a new copy                              |

**The copy's own address is not a company's.** The copy's own is where this installation of Vikha answers:
`https://vikha.local` with OrbStack, `http://127.0.0.1:<port>` with another Docker. A company's address is a name under
it, such as `https://acme.vikha.local`, which the person chooses on the page. From then on that is the address to give
the person: the copy's own under OrbStack shows no page any more and leads to the company opened last. Agents still
connect at the copy's own (`/mcp`).

**A copy's settings and secrets are never replaced.** When the installer says a copy was started and lacks a part, that
part is the person's to put back. When it says it kept an `.env` or a `secrets` folder under another name, tell the
person that name.

**When it stops** because the name or the address already belongs to something, ask the person which they want: to open
the copy that is there (the installer names its folder when Docker knows it), to bring back an old copy, or to
install beside it with the options the installer names (such as `--name vikha-2 --address vikha-2.local`, and a
`--folder` of its own).

## Only when the person asks

### Bring back an old copy

The person names the old copy's folder: run the line with `--from <that folder>`, and `--folder <another folder>` when
the old copy lies in `~/vikha`. It needs nothing else: it takes the old copy's secrets (`workspace.key`, which opens the
tokens kept in the data, among them), team, finance, dumps, settings and `compose.override.yaml`, loads the newest dump
before the first start, and moves the data of an earlier release to this one. The old folder, and its data in Docker,
stay as they are.

If the old copy runs in this Docker, the installer stops it (`docker compose stop`) once nothing else is in the way, and
the old copy writes its last dump as it stops. When it writes none, or `backups/` holds one of a later day or time that
would be loaded instead, nothing is brought back: the installer starts the old copy again and says why. An old copy that
runs on another machine is stopped there by the person before its folder is brought over; one with no dump in `backups/`
is refused before anything is made.

The newest dump is the one of the latest day in its name, and of that day the last `-stop` dump when there is one. A
copied file's own time says nothing. A dump an update made (`-before-` in its name) is never loaded by itself:

- when it is of a later day than the one loaded, the installer names it: tell the person;
- when the old copy has no other dump, nothing is made. If the copy is stopped, the installer gives the command that
  brings the newest of them back: ask the person whether they want that data, which ends where that update began.

The lines before the last name the dump that was loaded and its day, and any copy of that name that was not stopped.
Tell the person both: what was entered after that dump is not in the new copy.

When the installer says that Docker started the old copy from another folder, ask the person whether its folder was
moved. If it was, they start it once where it is now, as the installer says; if that is another copy, add the `--name`
it offers. When that folder still holds a copy, the installer offers only the `--name`: do not start the old copy.

If loading fails, the copy is not started, since it would open empty: put right what the output says and run the same
line again; it goes on from there.

### A second copy on this machine

A copy of its own, with its own data, for a team that must not share one: the line with a folder, a name and an address
of its own, `--folder ~/vikha-<name> --name vikha-<name> --address <name>.local`. The port is found by itself.

### Change a copy's address or port

In the copy's `.env`, change the lines that are there, never add a second one: `VIKHA_DOMAIN=<name>.local` and
`VIKHA_PORT`. Expected: `grep -cE '^ *(export +)?VIKHA_DOMAIN *[=:]' .env` → `1`. Then `docker compose up -d --wait`.
Never change `COMPOSE_PROJECT_NAME` of a copy that has data: Docker keeps the data under the name it had.

### Set the tracker by file

The page does the same in Settings → the workspace's settings; what is set here wins over the page.

1. **The team's Jira.** Ask the person for their Atlassian site and the keys of the Jira projects to read, then set
   in the copy's `.env`: `ATLASSIAN_SITE=https://<site>.atlassian.net`, `JIRA_PROJECT=<KEY>` (several:
   `<KEY>,<KEY>`; every one the account may see: `*`). Optional, if the person uses them:
   `PRIORITIES_PAGE_ID` (a Confluence page that ranks the projects), `TIME_OFF_CALENDAR_ID` or `TIME_OFF_ICS_URL`.

2. **The Atlassian account.** The person creates an API token at
   https://id.atlassian.com/manage-profile/security/api-tokens and writes `secrets/confluence.env` themselves:

   ```
   CONFLUENCE_EMAIL=<their Atlassian email>
   CONFLUENCE_TOKEN=<the token>
   ```

   Expected: the file exists with both names (check with `grep -c '^CONFLUENCE_' secrets/confluence.env` → `2`,
   never by reading it).

3. **Restart the copy** so that it reads them: `docker compose up -d --wait` in its folder.

### Set the team by file

Ask the person who is on the team, then write `team/config.toml`, one block per person (`account`
is the person's id in the task source; for Jira, the Atlassian account id that ends the profile page's address;
an older file's `jira` key is read the same):

```toml
timezone = "Europe/Lisbon"

[[person]]
name = "Nadia"
account = "<account id>"
week_hours = 40
email = "nadia@example.com"
away = ["2026-12-24..2026-12-31"]  # optional: days off
```

### Import payments

Only if the person has a payments file: put it at `finance/payments.json`, wait five seconds (the
copy hands it to the app), then `docker compose exec gantt node src/main.ts import-payments`. Expected: it exits
0; it fills an empty database only, once.

## Connect an AI agent

Once the copy runs, an AI agent (Claude Code, Claude, ChatGPT, or any MCP client) can read the plan and record money
received or a procurement through `https://<VIKHA_DOMAIN>/mcp`, under the same rules as the page. Settings →
Connections in Vikha shows each person that address with «Copy», the steps for each client, and the clients they
connected, with their rights and «Disconnect»; who may edit the workspace's settings sees everybody's.

**The one-step way** (any client that signs in with OAuth; no key passes through anyone's hands):

1. **Add the copy** (the person, anywhere):

   ```sh
   claude mcp add --scope user --transport http vikha https://<VIKHA_DOMAIN>/mcp
   ```

   Claude and ChatGPT take the same address in their own connector screen instead. Without OrbStack the address is
   `http://127.0.0.1:<VIKHA_PORT>/mcp`.

2. **Allow it** (the person, in the browser): in Claude Code run `/mcp`, pick `vikha` and sign in (or
   `claude mcp login vikha` from the shell). The copy's own window opens and names the client: tick the
   workspaces it may work in, pick «Read only» or «Read and record» in each, then «Allow». Expected: the window says it
   is done and Claude Code shows `vikha` connected; Settings → Connections lists the client.

3. **Check it works:** in a new Claude Code session, ask it to read the plan in Vikha. Expected: it calls `read_plan`
   and names the team's projects. A client allowed to read only is refused each tool that records; its rights change
   in Settings → Connections, and «Disconnect» there ends its access to that workspace at once; one that works in
   others too goes on there. A client on MCP 2026-07-28 may also subscribe to the plan's events (`milestone.moved`, `milestone.late`, `payment.received`, `payment.due`,
   `procurement.added`, `person.over_capacity`) by poll or push instead of reading the plan again.

**A workspace's key** (a client that cannot sign in with OAuth, only send a header). The key stands for the workspace's
owner: its agent works in that workspace with the owner's access, whoever signs in, where a client allowed on the
consent page works with the access of the person who allowed it. The key is a secret: the person issues it and runs the
command below in their own terminal; the agent tells them how and never sees, prints or types the key.

1. **The key** (the workspace's owner, in the browser): Settings → AI and agents → Agent key, «Issue a key». Expected:
   the key, 43 letters, digits, `-` and `_`, shown once. «Replace the key» makes a new one and «Remove the key» leaves
   none; the old one stops working at once. With no page at hand, in the copy's folder:
   `docker compose exec gantt node src/main.ts agent-key` makes a new key for the copy's first workspace, and
   `agent-key acme` for the one at `acme.<VIKHA_DOMAIN>`: only the first part of its address is typed.

2. **Connect Claude Code** (the person, anywhere):

   ```sh
   claude mcp add --scope user --transport http vikha https://<VIKHA_DOMAIN>/mcp --header "Authorization: Bearer <the key>"
   ```

   Expected: `claude mcp list` shows `vikha` connected. A certificate error there means this machine does not trust
   OrbStack's local certificate: use the `127.0.0.1` address instead. A `401` means the key is missing or not the last
   one issued: repeat step 1 and `claude mcp remove vikha`, then step 2.

**When Google lets nobody in any more.** A copy on its own machine is entered by the account alone once a workspace has
its owner's Google account. If that account cannot get in (the client was deleted at Google), give a name back to the
workspace, in the copy's folder: `docker compose exec gantt node src/main.ts open-by-name acme "Ola Berg"` for the one at
`acme.<VIKHA_DOMAIN>`: only the first part of its address is typed, and the name in quotes. Expected: a line saying that
the name opens the workspace again, as its owner; the page takes it at once, with no restart. It lasts until the owner
passes the test of the sign-in in Settings again. An agent may run it: it prints no secret.

Until people sign in to Vikha, an agent records a change on behalf of a person of the plan, the way the page asks
who enters it; the history shows that change's summary starting `Agent:`.

## Update

In Vikha: Settings → Updates → «Update to …»: it saves a dump of the data, downloads the release and restarts; if
the new version does not start, it loads the dump back and runs the version it had.

By itself: with the updater, a newer release goes in at night (02:00-05:00 in the team's time zone) the same way,
unless it is marked breaking; then Settings offers it with the button. The person turns that off and on in Settings →
Updates; `VIKHA_AUTO_UPDATE=off` in `.env` holds it off, and the switch is then only shown.
A copy on the Edge channel (Settings → Updates, or `VIKHA_CHANNEL=edge` in `.env`) gets every build of `main` the
same way, as `edge-<short commit>` (`README.md` → The channel: Stable or Edge).
The machine must be awake then (a Mac plugged in, «Prevent automatic sleeping» on: `README.md` → At night, by itself).

By command, in the copy's folder: read the copy's version first, never assume it (`grep '^VIKHA_VERSION=' .env`),
then the «Upgrade» section of the release's notes for that version: what to install first, and the steps of every
breaking release since (https://github.com/codestreamly/vikha/blob/main/deploy/llms.txt lists where they are). Then `bash upgrade.sh <version>`.
Expected: a line `upgrade: plan <n> steps and checks ...`, a line per step (done, or `not needed`), its last line
`upgrade: the copy runs <version>; open https://...`, and `/health` answers that version. An `upgrade.sh` that prints
no `upgrade: plan` line is older and does not run the steps: run them by hand first, as the notes say. If a step or
the new version fails, it says so, loads the dump back and runs the old version again.

Settings of the containers of the team's own go into `compose.override.yaml` beside `compose.yaml`: every update keeps
it in force. An edited `compose.yaml` is replaced by the release's, and the edited one is kept as the update's line
`upgrade: compose.yaml was edited in this copy: it is kept as ...` says; move its changes into `compose.override.yaml`.

A copy whose Settings says «Updated by command» has no updater (`README.md` → Which kind of copy this is says how
to tell the kinds apart, and gives the command). To give it the button, in its folder: unpack the bundle of the
version it runs and run `bash install.sh`; expected: `install: restart the copy to start what was added: docker compose up -d`.
Run that, then Settings → Updates shows the updater, and «Update to …» once a newer release is out. A copy that was
run from a checkout (its folder held no `compose.yaml`) runs from its own folder from then on.

## Back up and restore

The `backup` service writes a dump of the data to `backups/` every day and at every stop, and keeps 30 days. To load
the newest one into an empty database (after the Docker volumes were lost):

```sh
docker compose up -d --wait db
bash -c 'source backups.sh; restore_into "$(docker compose ps -q db)" "$1" postgres --role=vikha' _ backups/<the newest dump>
docker compose up -d
```

The file the owner of the copy saves on the page (Settings → Data and backups) is the same kind of dump, and loads the
same way: give its path in place of the last one. The copy's key, `secrets/workspace.key`, is in neither.

## Remove a copy

**Only on the person's own yes**, asked for this alone: it deletes the copy's data in Docker for good. Say which folder
the copy is in and what goes before you ask. In the copy's folder:

1. **Stop it:** `docker compose stop`. It writes a last dump into `backups/` as it stops; without it, what was entered
   since the day's dump does not come back. Expected: `ls -t backups | head -n 1` names a `gantt-<date>-<time>-stop.dump`
   of this minute, and `secrets/workspace.key` is there. If not, stop and tell the person: the data would have no copy.
2. **Remove its containers and its data in Docker:** `docker compose down --volumes`. Expected: exit code 0, and
   `docker volume ls` shows no `<name>_db` any more, `<name>` being `vikha` or the `COMPOSE_PROJECT_NAME` of its `.env`.
3. **Leave the folder.** Its settings, secrets and dumps are the person's, to keep or to move away; never delete it.

**To bring it back**, install again with `--from <the kept folder>` and a `--folder` of its own
([Bring back an old copy](#bring-back-an-old-copy)). Do not run the line on the kept folder itself: with its data gone
from Docker, that copy would open empty.

**The data of a copy whose folder is gone** stays in Docker. `docker volume ls` shows it: the names start with the
copy's name (`vikha_db`, `vikha_data`, `vikha_secrets`, `vikha_team`, `vikha_finance`; `vikha-acme_db` is another
copy's). Removing it is the same decision, and with no folder there is no dump to come back to: only after the
person's yes, `docker volume rm` with those exact names. Docker refuses one that a container still uses: stop there and
show the person.

## When a step fails

| Symptom                                                                    | Fix                                                                                                |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| The line ends with `curl: (22)` and `404`, or `curl: (6)`, `(7)` or `(28)` | A release is being published, or there is no network: run the same line again in a few minutes.    |
| `Vikha could not be downloaded`                                            | The same: run the same line again in a few minutes.                                                |
| `this script is not a release's`                                           | It was run from a clone: run the line of [Install](#install) instead.                              |
| `holds something else already`                                             | The folder is not Vikha's (no `VIKHA_VERSION` in its `.env`): `--folder <another folder>`.         |
| `denied` or `unauthorized` pulling `ghcr.io/codestreamly/vikha`            | An old login to ghcr.io is in the way: `docker logout ghcr.io`, then run the line again.           |
| `manifest unknown` pulling it                                              | A release this new is still being built: run the line again in some minutes.                       |
| `install: ... runs <version>, newer than this bundle's`                    | The old copy runs a newer build than the newest release: bring it back once that release is out.   |
| `port is already allocated`                                                | Another program took the port meanwhile: [change the port](#change-a-copys-address-or-port).       |
| The address does not answer, `/health` on `127.0.0.1` does                 | No OrbStack, or `VIKHA_DOMAIN` is not a `.local` name: use `http://127.0.0.1:<VIKHA_PORT>`.        |
| The red bar says «No Atlassian settings»                                   | The tracker is not set: on the page, or [by file](#set-the-tracker-by-file), then reload the page. |
