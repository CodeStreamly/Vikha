# Install Vikha

Written for an AI agent (Claude Code, Codex, Cursor...) that installs Vikha for a person; a person who installs by
hand follows the same steps. Vikha is a planning tool for a project manager and the team: milestones, the work
under them, each person's load, problems and payments, over the team's Jira.

What you end with: a copy of Vikha running in Docker on this machine, in a folder of its own, at its own address.

## Rules for the agent

- **Never type a secret.** The person enters every token and password themselves: the Atlassian API token, the
  `sudo` password, a GitHub sign-in. You tell them which file or prompt and wait. Never print a secret, never put one
  in a command line or in a chat message.
- **Decide alone** what needs no person: the folder, the address, the port, the project name.
- **Ask the person** for what only they know: their Atlassian site and Jira project, their team.
- **Check every step** against its expected result before the next one. When a result differs, read
  [When a step fails](#when-a-step-fails); if it is not there, stop and show the person the output.

## Before you start

| Need                                                     | Check                                         | Expected                       |
| -------------------------------------------------------- | --------------------------------------------- | ------------------------------ |
| Docker with compose (OrbStack, Docker Desktop or Engine) | `docker compose version`                      | `Docker Compose version v2...` |
| Docker running                                           | `docker info --format '{{.ServerVersion}}'`   | a version number, no error     |
| While the repository is private: GitHub CLI, signed in   | `gh auth status`                              | `Logged in to github.com`      |
| While the repository is private: read access to the repo | `gh repo view CodeStreamly/Vikha --json name` | `{"name":"Vikha"}`             |
| `openssl`, `tar`, `curl`                                 | `command -v openssl tar curl`                 | three paths                    |

OrbStack gives the copy an `https://<name>.local` address; with another Docker the address is
`http://127.0.0.1:<port>`.

## Install

1. **Pick the release.** Private repository:
   `gh release list --repo CodeStreamly/Vikha --exclude-drafts --json tagName --jq '[.[].tagName | select(startswith("vikha-v"))][0]'`.
   Expected: a tag like `vikha-v0.3.0`; the version is what follows `vikha-v`. Set `VERSION` to it.

2. **Make the copy's folder** (one folder per copy; `~/vikha` unless the person names another):
   `mkdir -p ~/vikha && cd ~/vikha`. Expected: an empty folder. A folder that already has `.env` is a copy already:
   stop and ask the person.

3. **Download and unpack the bundle.** Private repository:
   `gh release download "vikha-v${VERSION}" --repo CodeStreamly/Vikha --pattern "vikha-deploy-${VERSION}.tar.gz" && tar -xzf "vikha-deploy-${VERSION}.tar.gz"`.
   Public:
   `curl -fsSL "https://github.com/codestreamly/vikha/releases/download/vikha-v${VERSION}/vikha-deploy-${VERSION}.tar.gz" | tar -xz`.
   Expected: `compose.yaml`, `install.sh`, `upgrade.sh`, `backups.sh`, `.env.example`, `INSTALL.md` in the folder.

4. **Let Docker read the private image** (skip once the repository is public). The person runs
   `gh auth refresh -h github.com -s read:packages` (it opens their browser), then you run
   `gh auth token | docker login ghcr.io -u "$(gh api user --jq .login)" --password-stdin`.
   Expected: `Login Succeeded`. The account must be signed in to `gh` the usual way (`gh auth login`): a
   fine-grained personal access token cannot read packages at all, and GitHub answers it 403.

5. **Prepare the folder:** the person runs `bash install.sh` in it (it asks for their password once, for `sudo`:
   it gives each generated secret to the container user that reads it). Expected: its last line
   `install: ... is ready`, and `.env`, `secrets/`, `team/`, `finance/`, `backups/` exist. It never overwrites a copy.

6. **Name the address** (a second copy on this machine needs its own). In `.env`: `VIKHA_DOMAIN=<name>.local`
   (default `vikha-team.local`), `VIKHA_PORT` (default `63300`) and, for a second copy,
   `COMPOSE_PROJECT_NAME=vikha-<name>`. Expected: no other copy uses the same three
   (`docker compose ls`, `docker ps --format '{{.Ports}}'`).

7. **Point it at the team's Jira.** Ask the person for their Atlassian site and Jira project key, then set in
   `.env`: `ATLASSIAN_SITE=https://<site>.atlassian.net`, `JIRA_PROJECT=<KEY>`. Optional, if the person uses them:
   `PRIORITIES_PAGE_ID` (a Confluence page that ranks the projects), `TIME_OFF_CALENDAR_ID` or `TIME_OFF_ICS_URL`.

8. **The Atlassian account.** The person creates an API token at
   https://id.atlassian.com/manage-profile/security/api-tokens and writes `secrets/confluence.env` themselves:

   ```
   CONFLUENCE_EMAIL=<their Atlassian email>
   CONFLUENCE_TOKEN=<the token>
   ```

   Expected: the file exists with both names (check with `grep -c '^CONFLUENCE_' secrets/confluence.env` → `2`,
   never by reading it).

9. **The team.** Ask the person who is on the team, then write `team/config.toml`, one block per person (`jira` is
   the person's Atlassian account id: in Jira, the profile page's address ends with it):

   ```toml
   timezone = "Europe/Lisbon"

   [[person]]
   name = "Nadia"
   jira = "<account id>"
   week_hours = 40
   email = "nadia@example.com"
   away = ["2026-12-24..2026-12-31"]  # optional: days off
   ```

10. **Start it:** `docker compose up -d --wait`. Expected: every service `Healthy` or `Running`, the command exits 0.

11. **Check it works:**
    - `curl -sk https://<VIKHA_DOMAIN>/health` (without OrbStack: `curl -s http://127.0.0.1:<VIKHA_PORT>/health`).
      Expected: `{"status":"ok","version":"<VERSION>",...}`.
    - Open the address in a browser. Expected: Vikha's chart with the team's projects, and no red «could not
      refresh» bar at the top (that bar names what is missing: usually step 7 or 8).

12. **Payments** (only if the person has a payments file): put it at `finance/payments.json`, then
    `docker compose exec gantt node src/main.ts import-payments`. Expected: it exits 0; it fills an empty database
    only, once.

Tell the person the address, and that Settings → Updates updates the copy.

## Update

In Vikha: Settings → Updates → «Update to …»: it saves a dump of the data, downloads the release and restarts; if
the new version does not start, it loads the dump back and runs the version it had.

While the repository is private, Docker must be able to read the image first: do step 4 of Install once (a
copy installed earlier may have lost its login), then check it with
`docker pull ghcr.io/codestreamly/vikha:<version>`. Expected: the image is pulled, no `denied` or `unauthorized`.

By command, in the copy's folder: read the release's notes first (a release marked breaking says what to do by hand
before), then `bash upgrade.sh <version>`. Expected: its last line `upgrade: the copy runs <version>; open https://...`,
and `/health` answers that version. If the new version does not start, it says so and runs the old one again.

## Back up and restore

The `backup` service writes a dump of the data to `backups/` every day and at every stop, and keeps 30 days. To load
the newest one into an empty database (after the Docker volumes were lost):

```sh
docker compose up -d --wait db
bash -c 'source backups.sh; restore_into "$(docker compose ps -q db)" "$1" postgres --role=vikha' _ backups/<the newest dump>
docker compose up -d
```

## When a step fails

| Symptom                                                         | Fix                                                                                             |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `gh: HTTP 404` or `release not found` (steps 1, 3)              | The person's GitHub account has no access to CodeStreamly/Vikha yet: they ask the owner for it. |
| `denied` or `unauthorized` pulling `ghcr.io/codestreamly/vikha` | Step 4 was skipped or its token lacks `read:packages`: repeat step 4.                           |
| `install: ... .env exists`                                      | The folder is a copy already: use another folder, or update this one instead.                   |
| `sudo: a password is required` when you run `install.sh`        | The person runs it (step 5); you cannot type their password.                                    |
| `port is already allocated`                                     | Another copy or program holds `VIKHA_PORT`: pick another port in `.env` (step 6).               |
| The address does not answer, `/health` on `127.0.0.1` does      | No OrbStack, or `VIKHA_DOMAIN` is not a `.local` name: use `http://127.0.0.1:<VIKHA_PORT>`.     |
| The red bar says «No Atlassian settings»                        | Step 7 or 8 is missing; after fixing, `docker compose up -d` and reload the page.               |
