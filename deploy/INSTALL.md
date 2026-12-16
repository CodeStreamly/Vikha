# Install Vikha @VERSION@ on your own machine

You need Docker (Docker Desktop, OrbStack or Docker Engine with the compose plugin) and nothing else. Everything
below runs in a new folder of your own, for example `~/vikha`; that folder holds your copy's settings, secrets and
database dumps.

## Install

```sh
mkdir -p ~/vikha && cd ~/vikha
curl -fsSL https://github.com/codestreamly/vikha/releases/download/vikha-v@VERSION@/vikha-deploy-@VERSION@.tar.gz | tar -xz
bash install.sh
```

`install.sh` makes what a new copy needs, once: `.env` from `.env.example` (with this folder's path),
`secrets/` with three random passwords (the database's, its superuser's and the one the app and the updater share),
and the folders `team/`, `finance/` and `backups/`. It asks for your password once (`sudo`): each secret is given to
the container user that reads it, so no one else on this machine can read it (`README.md` in the Vikha repository,
`deploy/`, says which). Then:

1. Fill in `.env`: your Atlassian site, the Jira project and, if you use them, the priorities page and the calendar.
   The install's Docker project is `vikha`; a second install on the same machine sets its own `COMPOSE_PROJECT_NAME`,
   `VIKHA_DOMAIN` and `VIKHA_PORT` there, so the two never share containers, volumes, an address or a port.
2. Put your team in `team/config.toml` and, if you have one, your payments in `finance/payments.json`.
3. Put the Atlassian account into `secrets/confluence.env` (`CONFLUENCE_EMAIL=...`, `CONFLUENCE_TOKEN=...`).
4. Start it: `docker compose up -d`, then open https://vikha-team.local (or the `.local` name you set as
   `VIKHA_DOMAIN` in `.env`). With OrbStack that is your copy's only address; any other host name is refused. Without
   OrbStack, open http://127.0.0.1:63300 (`VIKHA_PORT`) instead.
5. Once, if you have a payments file: `docker compose exec gantt node src/main.ts import-payments`.

## Update

In Vikha: Settings → Updates → «Update to …». It saves a dump of your data, downloads the release and
restarts; if the new version does not start, it loads the dump back and runs the version you had.

Or by command, in this folder: `bash upgrade.sh <version>`. Read the release's notes first: a release marked
breaking says what to do by hand before.

## Back up and restore

The `backup` service writes a dump of your data to `backups/` every day and at every stop, and keeps 30 days. To load
the newest one into an empty database (after the Docker volumes were lost):

```sh
docker compose up -d --wait db
bash -c 'source backups.sh; restore_into "$(docker compose ps -q db)" "$1" postgres --role=vikha' _ backups/<the newest dump>
docker compose up -d
```
