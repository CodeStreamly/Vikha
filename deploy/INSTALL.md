# Install Vikha

Written for an AI agent (Claude Code, Codex, Cursor...) that installs Vikha for a person; a person who installs by
hand follows the same steps. Vikha is a planning tool for a project manager and the team: milestones, the work
under them, each person's load, problems and payments, over the team's Jira.

What you end with: a copy of Vikha running in Docker on this machine, in a folder of its own, at its own address.

## Rules for the agent

- **Never type a secret.** The person enters every token and password themselves: the Atlassian API token, the
  `sudo` password. You tell them which file or prompt and wait. Never print a secret, never put one
  in a command line or in a chat message.
- **Decide alone** what needs no person: the folder, the address, the port, the project name.
- **Ask the person** for what only they know: their Atlassian site and Jira project, their team.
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

1. **Pick the release:**
   `curl -fsSL "https://api.github.com/repos/CodeStreamly/Vikha/releases?per_page=20" | grep -o '"tag_name": *"vikha-v[^"]*"' | head -1`.
   Expected: a tag like `vikha-v0.4.1`; the version is what follows `vikha-v`. Set `VERSION` to it.

2. **Make the copy's folder** (one folder per copy; `~/vikha` unless the person names another):
   `mkdir -p ~/vikha && cd ~/vikha`. Expected: an empty folder. A folder that already has `.env` is a copy already:
   stop and ask the person.

3. **Download and unpack the bundle:**
   `curl -fsSL "https://github.com/codestreamly/vikha/releases/download/vikha-v${VERSION}/vikha-deploy-${VERSION}.tar.gz" | tar -xz`.
   Expected: `compose.yaml`, `install.sh`, `upgrade.sh`, `backups.sh`, `.env.example`, `INSTALL.md` in the folder.

4. **Prepare the folder:** the person runs `bash install.sh` in it (it asks for their password once, for `sudo`:
   it gives each generated secret to the container user that reads it). Expected: its last line
   `install: ... is ready`, and `.env`, `secrets/`, `team/`, `finance/`, `backups/` exist. It never overwrites a copy.

5. **Name the address** (a second copy on this machine needs its own). In `.env`: `VIKHA_DOMAIN=<name>.local`
   (default `vikha-team.local`), `VIKHA_PORT` (default `63300`) and, for a second copy,
   `COMPOSE_PROJECT_NAME=vikha-<name>`. Expected: no other copy uses the same three
   (`docker compose ls`, `docker ps --format '{{.Ports}}'`).

6. **Point it at the team's Jira.** Ask the person for their Atlassian site and Jira project key, then set in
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
    - Open the address in a browser. Expected: Vikha's chart with the team's projects, and no red «could not
      refresh» bar at the top (that bar names what is missing: usually step 6 or 7).

11. **Payments** (only if the person has a payments file): put it at `finance/payments.json`, then
    `docker compose exec gantt node src/main.ts import-payments`. Expected: it exits 0; it fills an empty database
    only, once.

Tell the person the address, and that Settings → Updates updates the copy.

## Update

In Vikha: Settings → Updates → «Update to …»: it saves a dump of the data, downloads the release and restarts; if
the new version does not start, it loads the dump back and runs the version it had.

By command, in the copy's folder: read the release's notes first (a release marked breaking says what to do by hand
before), then `bash upgrade.sh <version>`. Expected: its last line `upgrade: the copy runs <version>; open https://...`,
and `/health` answers that version. If the new version does not start, it says so and runs the old one again.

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
| `sudo: a password is required` when you run `install.sh`        | The person runs it (step 4); you cannot type their password.                                |
| `port is already allocated`                                     | Another copy or program holds `VIKHA_PORT`: pick another port in `.env` (step 5).           |
| The address does not answer, `/health` on `127.0.0.1` does      | No OrbStack, or `VIKHA_DOMAIN` is not a `.local` name: use `http://127.0.0.1:<VIKHA_PORT>`. |
| The red bar says «No Atlassian settings»                        | Step 6 or 7 is missing; after fixing, `docker compose up -d` and reload the page.           |
