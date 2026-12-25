# Install Vikha

Written for an AI agent (Claude Code, Codex, Cursor...) that installs Vikha for a person; a person who installs by
hand follows the same steps. Vikha is a planning tool for a project manager and the team: milestones, the work
under them, each person's load, problems and payments, over the team's Jira.

What you end with: a copy of Vikha running in Docker on this machine, in a folder of its own, at its own address.

## Rules for the agent

- **Never type a secret.** The person enters every token and password themselves: the Atlassian API token, the
  password of any account. You tell them which file or prompt and wait. Never print a secret, never put one
  in a command line or in a chat message.
- **Ask first, in one message**, each question with its default so a «yes» takes them all, and nothing else before
  the copy runs:
  1. Where: the copy's folder (default `~/vikha`).
  2. New, or brought back from an old copy's folder (then: which folder).
     Look for old copies first and offer each found as its own answer, with its full path:
     `find ~ -maxdepth 4 -name compose.yaml -exec grep -l '^name: vikha$' {} + 2>/dev/null`, each parent folder
     that also holds `.env` and `secrets/`. Recommend one found over «New»; a path is an answer, never «type it in».
  3. The address (default `vikha.local`).
  4. The port (default `63300`; if it is taken, say so and offer the next free one).
- **Decide alone** the rest that needs no person, such as the compose project name.
- **Install only.** Ask nothing about the tracker, its account or the team: the person sets them on the page
  (Settings → the workspace's settings). Steps 6 to 8 run only when the person asks for them here.
- **Check every step** against its expected result before the next one. When a result differs, read
  [When a step fails](#when-a-step-fails); if it is not there, stop and show the person the output.

## Before you start

| Need                                                     | Check                                       | Expected                       |
| -------------------------------------------------------- | ------------------------------------------- | ------------------------------ |
| Docker with compose (OrbStack, Docker Desktop or Engine) | `docker compose version`                    | `Docker Compose version v2...` |
| Docker running                                           | `docker info --format '{{.ServerVersion}}'` | a version number, no error     |
| `openssl`, `tar`, `curl`                                 | `command -v openssl tar curl`               | three paths                    |

OrbStack gives the copy an `https://<name>.local` address; with another Docker the address is
`http://127.0.0.1:<port>`.

## Install

0. **Ask the person, and wait for the answers.** Nothing on the disk or in Docker changes before them. Look for
   old copies first (the command under «Ask first, in one message» above), then ask its four questions in one
   message, each with its default, an old copy found offered as an answer with its full path. Expected: the four
   answers. Never pick them yourself, even when a default looks obvious.

1. **Pick the release:**
   `curl -fsSL "https://api.github.com/repos/CodeStreamly/Vikha/releases?per_page=20" | grep -o '"tag_name": *"vikha-v[^"]*"' | head -1`.
   Expected: a tag like `vikha-v0.4.1`; the version is what follows `vikha-v`. Set `VERSION` to it.

2. **Make the copy's folder**, the one the person named (one folder per copy):
   `mkdir -p <folder> && cd <folder>`. Expected: an empty folder. A folder that already has `.env` is a copy already:
   stop and ask the person.

3. **Download and unpack the bundle:**
   `curl -fsSL "https://github.com/codestreamly/vikha/releases/download/vikha-v${VERSION}/vikha-deploy-${VERSION}.tar.gz" | tar -xz`.
   Expected: `compose.yaml`, `install.sh`, `upgrade.sh`, `backups.sh`, `.env.example`, `INSTALL.md` and
   `upgrade-manifest.json` in the folder.

4. **Prepare the folder:** run `bash install.sh` in it; it needs no password and no root. Expected: its last line
   `install: ... is ready`, and `.env`, `secrets/`, `team/`, `finance/`, `backups/` exist. It never overwrites a copy.
   **Brought back from an old copy:** if the old copy still runs, stop it first, in its folder: `docker compose stop`.
   It writes a last dump as it stops; without it, what was entered since the day's dump does not come. Then run
   `bash install.sh --from <the old copy's folder>` in the new folder instead. It takes the old copy's secrets
   (`workspace.key`, which opens the tokens kept in the data, among them), team, finance, dumps, settings and
   `compose.override.yaml`, and prints the newest dump and three commands. If it says that `workspace.key` is missing,
   run the command it prints before anything else. Do step 5, skip steps 6 to 8 (they came with it), run the three
   commands one by one instead of step 9, then step 10. Expected: each exits 0; when the second fails, stop: nothing
   was loaded, and starting the copy would open it empty. For an old copy of an earlier release the third is
   `bash upgrade.sh <VERSION>`, which moves its data to this release and goes back to the old one if that fails. The volumes are named by the project, `vikha`
   (`name:` in `compose.yaml`) unless `.env` sets `COMPOSE_PROJECT_NAME`, whatever the folder: if
   `docker volume ls` already shows `<that name>_db` (the old copy's data still in Docker), stop and ask the person.

5. **Name the address** the person chose (a second copy on this machine needs its own). In `.env`, change the lines
   that are there, never add a second one: `VIKHA_DOMAIN=<name>.local` (`vikha.local` already in a new copy; one
   brought back holds the old copy's), `VIKHA_PORT` and, for a second copy, `COMPOSE_PROJECT_NAME=vikha-<name>`.
   Expected: `grep -cE '^ *(export +)?VIKHA_DOMAIN *[=:]' .env` → `1`, and no other copy uses the
   same three (`docker compose ls`, `docker ps --format '{{.Ports}}'`).

6. **Point it at the team's Jira** (only when the person asks for it here; else they do it on the page). Ask the
   person for their Atlassian site and Jira project key, then set in
   `.env`: `ATLASSIAN_SITE=https://<site>.atlassian.net`, `JIRA_PROJECT=<KEY>`. Optional, if the person uses them:
   `PRIORITIES_PAGE_ID` (a Confluence page that ranks the projects), `TIME_OFF_CALENDAR_ID` or `TIME_OFF_ICS_URL`.

7. **The Atlassian account.** The person creates an API token at
   https://id.atlassian.com/manage-profile/security/api-tokens and writes `secrets/confluence.env` themselves:

   ```
   CONFLUENCE_EMAIL=<their Atlassian email>
   CONFLUENCE_TOKEN=<the token>
   ```

   Expected: the file exists with both names (check with `grep -c '^CONFLUENCE_' secrets/confluence.env` → `2`,
   never by reading it).

8. **The team.** Ask the person who is on the team, then write `team/config.toml`, one block per person (`account`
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

9. **Start it:** `docker compose up -d --wait`. Expected: every service `Healthy` or `Running`, the command exits 0.

10. **Check it works:**
    - `curl -sk https://<VIKHA_DOMAIN>/health` (without OrbStack: `curl -s http://127.0.0.1:<VIKHA_PORT>/health`).
      Expected: `{"status":"ok","version":"<VERSION>",...}`.
    - Open the address in a browser. Expected: Vikha's page. Until the tracker is set (on the page, or by steps 6
      and 7) the chart has no projects and its bar at the top says what is missing.

11. **Payments** (only if the person has a payments file): put it at `finance/payments.json`, wait five seconds (the
    copy hands it to the app), then `docker compose exec gantt node src/main.ts import-payments`. Expected: it exits
    0; it fills an empty database only, once.

Then open the address for the person (macOS: `open https://<VIKHA_DOMAIN>`; Linux: `xdg-open`) and end there:
everything else (signing in, the tracker, the team, connecting an agent) the person does on the page.

## Connect an AI agent

Once the copy runs, an AI agent (Claude Code, Claude, ChatGPT, or any MCP client) can read the plan and record money
received or a procurement through `https://<VIKHA_DOMAIN>/mcp`, under the same rules as the page. Settings →
Connections in Vikha shows that address with «Copy», the steps for each client, and every client connected, with its
rights and «Disconnect».

**The one-step way** (any client that signs in with OAuth; no key passes through anyone's hands):

1. **Add the copy** (the person, anywhere):

   ```sh
   claude mcp add --scope user --transport http vikha https://<VIKHA_DOMAIN>/mcp
   ```

   Claude and ChatGPT take the same address in their own connector screen instead. Without OrbStack the address is
   `http://127.0.0.1:<VIKHA_PORT>/mcp`.

2. **Allow it** (the person, in the browser): in Claude Code run `/mcp`, pick `vikha` and sign in (or
   `claude mcp login vikha` from the shell). The copy's own window opens and names the client: pick «Read only» or
   «Read and propose», then «Allow». Expected: the window says it is done and Claude Code shows `vikha` connected;
   Settings → Connections lists the client.

3. **Check it works:** in a new Claude Code session, ask it to read the plan in Vikha. Expected: it calls `read_plan`
   and names the team's projects. A client allowed to read only is refused each tool that records; its rights change
   in Settings → Connections, and «Disconnect» there stops its tokens at once. A client on MCP 2026-07-28 may also
   subscribe to the plan's events (`milestone.moved`, `milestone.late`, `payment.received`, `payment.due`,
   `procurement.added`, `person.over_capacity`) by poll or push instead of reading the plan again.

**The copy's key** (a client that cannot sign in with OAuth, only send a header). The key stands for the copy's
owner: its agent works with the owner's access, whoever signs in, where a client allowed on the consent page works
with the access of the person who allowed it. The key is a secret: the person
runs both commands below in their own terminal; the agent tells them the commands and never sees, prints or types the
key.

1. **The key** (the person, in the copy's folder): `docker compose exec gantt node src/main.ts agent-key`.
   Expected: a line `Agent key: <43 letters, digits, - and _>`. It is shown once; running the command again makes a
   new key and the old one stops working.

2. **Connect Claude Code** (the person, anywhere):

   ```sh
   claude mcp add --scope user --transport http vikha https://<VIKHA_DOMAIN>/mcp --header "Authorization: Bearer <the key>"
   ```

   Expected: `claude mcp list` shows `vikha` connected. A certificate error there means this machine does not trust
   OrbStack's local certificate: use the `127.0.0.1` address instead. A `401` means the key is missing or not the last
   one issued: repeat step 1 and `claude mcp remove vikha`, then step 2.

Until people sign in to Vikha, an agent records a change on behalf of a person of the plan, the way the page asks
who enters it; the history shows that change's summary starting `Agent:`.

## Update

In Vikha: Settings → Updates → «Update to …»: it saves a dump of the data, downloads the release and restarts; if
the new version does not start, it loads the dump back and runs the version it had.

By itself: with the updater, a newer release goes in at night (02:00-05:00 in the team's time zone) the same way,
unless it is marked breaking; then Settings offers it with the button. `VIKHA_AUTO_UPDATE=off` in `.env` stops it.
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
to tell the kinds apart). To give it the button, in its folder: unpack the bundle of the version it runs, as in
Install, and run `bash install.sh`; expected: `install: restart the copy to start what was added: docker compose up -d`.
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

## When a step fails

| Symptom                                                         | Fix                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `denied` or `unauthorized` pulling `ghcr.io/codestreamly/vikha` | An old login to ghcr.io is in the way: `docker logout ghcr.io`, then try again.             |
| `install: this copy has everything` in a folder meant to be new | The folder is a copy already, left as it was: use another folder, or update this one.       |
| `install: ... runs <version>, newer than this bundle's`         | The old copy's data is newer than this bundle: do step 3 again with that version or later.  |
| `port is already allocated`                                     | Another copy or program holds `VIKHA_PORT`: pick another port in `.env` (step 5).           |
| The address does not answer, `/health` on `127.0.0.1` does      | No OrbStack, or `VIKHA_DOMAIN` is not a `.local` name: use `http://127.0.0.1:<VIKHA_PORT>`. |
| The red bar says «No Atlassian settings»                        | Step 6 or 7 is missing; after fixing, `docker compose up -d` and reload the page.           |
