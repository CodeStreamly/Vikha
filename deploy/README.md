# A team's own copy of Vikha

This repository is where Vikha is developed, on invented data only (`bash scripts/seed.sh`). A team that uses Vikha
runs its own copy: a released image, its own PostgreSQL, its own secrets and dumps, in a folder of its own outside
this repository. Nothing in the copy's folder is code; nothing in this repository is the team's data.

## What the copy is

- `deploy/compose.yaml`: the app (`ghcr.io/codestreamly/vikha:<version>`, a released tag, never a working tree), a
  PostgreSQL 17 of its own, and the `backup` service that dumps the app's schema once a day and at every stop.
- The compose project is `vikha-copy`, so its containers (`vikha-copy-gantt-1`, ...) and volumes (`vikha-copy_db`,
  `vikha-copy_data`) never share a name with development's project `vikha`. Stopping or wiping one leaves the other
  untouched. A second copy on the same machine sets its own `COMPOSE_PROJECT_NAME` and `VIKHA_PORT` in its `.env`.
- The app answers on `http://127.0.0.1:63300` (`VIKHA_PORT`), bound to this machine only; development's is 63200.

## The copy's folder

Anywhere outside this repository, for example `~/vikha-acme`. It holds only:

| Path               | What                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `.env`             | the image's version and the workspace's settings (below)                                           |
| `secrets/`         | `db_password` (the app's role), `db_admin_password` (the superuser), the workspace's own secrets   |
| `team/config.toml` | the people, their norms and the time zone (`apps/gantt/seed/team/config.toml` shows the shape)     |
| `finance/`         | `payments.json`, read once by `import-payments` (`apps/gantt/seed/finance/payments.json` shows it) |
| `backups/`         | the dumps: `gantt-<date>.dump` daily, `gantt-<date>-<time>-stop.dump` at a stop, 30 days kept      |

The `.env`:

```sh
VIKHA_VERSION=0.4.0          # the release the copy runs; deploy/upgrade.sh changes it
VIKHA_PORT=63300
# COMPOSE_PROJECT_NAME=vikha-acme   only for a second copy on the same machine
ATLASSIAN_SITE=https://example.atlassian.net
JIRA_PROJECT=ACME
PRIORITIES_PAGE_ID=
TIME_OFF_CALENDAR_ID=
```

The keys after the first three are the workspace's, as `apps/gantt/.env.example` lists them.

## Start it

```sh
cd ~/vikha-acme
mkdir -p secrets team finance backups
for name in db_password db_admin_password; do openssl rand -base64 32 | tr -d '\n' > "secrets/${name}"; done
chmod 644 secrets/db_password secrets/db_admin_password   # read by the containers' own users
docker compose --project-directory . --file <vikha>/deploy/compose.yaml up -d
docker compose --project-directory . --file <vikha>/deploy/compose.yaml exec gantt node src/main.ts import-payments
```

`<vikha>` is a checkout of this repository at the release's tag (`git checkout vikha-v0.4.0`): only `deploy/` and
`scripts/backups.sh` are read from it. On its first start the database makes the app's role `vikha` (no
superuser); the app applies its migrations at every start.

## Upgrade it

Read the release's notes first (`CHANGELOG.md`, or the release on GitHub): a release marked breaking says what to do
by hand before. Then, from the copy's folder:

```sh
bash <vikha>/deploy/upgrade.sh 0.5.0
```

It pulls the image, stops the app, dumps its schema into `backups/` (`gantt-<time>-before-0.5.0.dump`), starts the
new image and waits for `/health` to answer `ok` with `0.5.0`; then it writes `VIKHA_VERSION=0.5.0` into `.env`. If
the new version does not come up, it loads that dump back and starts the previous image again, and says so.

## Restore it after the volumes were lost

The newest dump of `backups/` loads into the copy's empty database as the app's role, in one transaction, the way
`scripts/restore.sh` loads one in development (`restore_into` in `scripts/backups.sh`):

```sh
compose() { docker compose --project-directory . --file <vikha>/deploy/compose.yaml "$@"; }
compose up -d --wait db
bash -c 'source "$0"; restore_into "$1" "$2" postgres --role=vikha' \
  <vikha>/scripts/backups.sh "$(compose ps -q db)" backups/<the newest dump>
compose up -d
```
