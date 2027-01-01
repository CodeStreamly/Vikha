# A team's own copy of Vikha

This repository is where Vikha is developed, on the invented demo studio only (`bash scripts/seed.sh`). A team that uses Vikha
runs its own copy: a released image, its own PostgreSQL, its own secrets and dumps, in a folder of its own outside
this repository. Nothing in the copy's folder is code from a checkout; nothing in this repository is the team's data.

## What a release brings

Each product release (`vikha-vX.Y.Z` on GitHub, `.github/workflows/release.yml`) has:

- the image `ghcr.io/codestreamly/vikha:<version>` (and `:latest`): the app;
- the image `ghcr.io/codestreamly/vikha:<version>-updater`: the copy's updater (below), the same server with the
  Docker CLI and `upgrade.sh`;
- the install command `install-vikha.sh`, which `INSTALL.md`'s one line downloads and runs;
- the bundle `vikha-deploy-<version>.tar.gz` (`scripts/bundle.sh`), everything a copy's folder needs, with the version
  written in;
- `upgrade-manifest.json` on its own: every breaking release's upgrade steps (`deploy/upgrades/`, joined);
- notes that open with the «Upgrade» section (from the upgrade files: by the version a copy runs, what to install
  first and which steps apply), then how to install or update, then the changelog.

Only plain `X.Y.Z` tags count as releases; the server compares them by SemVer (`@vikha/domain` → `semver.ts`).

## What the copy is

- `compose.yaml` (from `deploy/`): the app (a released tag, never a working tree), a PostgreSQL 17 of its own, the
  `backup` service that dumps the app's schema once a day and at every stop, and, in the profile `updater`, the
  updater.
- The compose project is `vikha`; development's is `vikha-dev`, so their containers and volumes never share a name.
  A second install on the same machine sets its own `COMPOSE_PROJECT_NAME`, `VIKHA_DOMAIN` and `VIKHA_PORT` in its
  `.env`.
- The copy's own address is `https://<VIKHA_DOMAIN>`: `https://vikha.local` unless `.env` sets another `.local` name;
  each workspace opens at its address under it, `https://acme.<VIKHA_DOMAIN>`, and the copy's own leads a person
  there; agents connect at the copy's own. Compose gives the name and every name one label under it to OrbStack as the
  app's domains (over https, with OrbStack's own certificate) and to the app as its host names (`ALLOWED_HOSTS`); a
  request for any other host is refused. Under a public name the app answers the copy's own name only, unless `.env`
  sets `VIKHA_WORKSPACE_ADDRESSES`, whose comment in `deploy/.env.example` says what must hold first. `install.sh` and
  `upgrade.sh` print the copy's own. On a machine without OrbStack the app is at `http://127.0.0.1:63300`
  (`VIKHA_PORT`), bound to this machine only, and every workspace opens at that one address. OrbStack's automatic
  `<service>.vikha.orb.local` names are not addresses of the app.
  Development's address is `https://vikha-dev.local` (`apps/gantt/README.md`).
- With a Google client of the copy's own, Google answers at one address, registered with that client: on a copy on its
  own machine `http://127.0.0.1:<VIKHA_PORT>/auth/back` (Google takes no `.local` name), so another `VIKHA_PORT` means
  registering the new address; on a copy on the internet `https://<VIKHA_DOMAIN>/auth/back`. The sign-in ends at the
  address it was started from. The client is entered on the page, never in `.env`: in a workspace's settings → System →
  «Sign in with Google», by whoever manages the copy. The page shows the address to register and the steps at Google; a
  client is in use once a sign-in through it has succeeded, and until then the way in stays as it was.

## Install

With one line, which is in [`INSTALL.md` → Install](INSTALL.md#install) with its options. It runs `install-vikha.sh`: the
bundle of the release it came with goes into the copy's folder, `install.sh` makes the folder ready, and the copy is started and
opened.

`install.sh` (`deploy/install.sh`) needs no root. In a new folder it writes `.env` from `.env.example` with the
folder's absolute path, the three secrets, and the folders below; in a copy's folder it only adds what is missing
(Which kind of copy this is, below).

The secrets are yours (`secrets/` 0700, the files 0600), never readable by the machine's other people, and no step
needs root, on macOS or Linux. At every start the one-shot service `secret-copy` reads `secrets/` as root inside
Docker and writes each secret into the volume `secrets`, owned by the container user that reads it:
`db_admin_password` to postgres (999:999, 0400), `db_password` to postgres and the app's group (999:10001, 0440),
`updater_secret` to the app (10001:10001, 0400). The services read them at `/run/secrets`. Compose's own `secrets:`
cannot do this: it mounts the host file with the host's owner and ignores `uid`, `gid` and `mode` outside Swarm.
`confluence.env` is read by `docker compose` itself.

`team/` and `finance/` are yours in the same way (0700). While the copy runs, the service `folder-copy` reads
`team/config.toml` and `finance/payments.json` as root inside Docker and keeps a copy of each for the app
(10001:10001, 0400), so a file you edit, add or remove reaches the app within a few seconds, with no restart. A file
it cannot copy is said in `docker compose logs folder-copy`, and the app keeps the last copy of it.

## The copy's folder

| Path                    | What                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| the bundle's files      | `compose.yaml`, the scripts, `.env.example`, `INSTALL.md`, the manifest                                    |
| `compose.override.yaml` | the team's own settings of the containers, when it has any (Update, below); no update changes it           |
| `.env`                  | the release the copy runs, the updater's three lines, and the workspace's settings (`.env.example`)        |
| `secrets/`              | `db_password`, `db_admin_password`, `updater_secret`, `confluence.env`, `workspace.key` (seals the tokens) |
| `team/config.toml`      | the people, their norms and the time zone (`deploy/examples/config.toml` shows the shape)                  |
| `finance/`              | `payments.json`, read once by `import-payments` (`deploy/examples/payments.json` shows it)                 |
| `backups/`              | the dumps: `gantt-<date>.dump` daily, `gantt-<date>-<time>-stop.dump` at a stop, 30 days kept              |

**Moving the folder.** The containers keep the absolute paths of their bind mounts (`secrets/`, `backups/`), and
a plain `docker compose up -d` from the new place does not recreate every one of them: the database then fails to
start on a path that is gone. Stop the copy (`docker compose stop`, which also writes a stop dump), move the
folder, then from the new place run `docker compose up -d --force-recreate`. The data lives in the named volume
(`<project>_db`), which a recreate keeps.

## Update

**From Settings.** Settings shows the running version, its build and the newest release (read from the registry's
public tag list, read again every five minutes). With the updater on, «Update to X» starts it; the page follows the steps
(backup, download, restart) and reloads onto the new version, or shows that the copy went back to the old one.

**At night, by itself.** With the updater on, the copy installs a newer release by itself between 02:00 and 05:00
in the team's time zone (`team/config.toml`), the same way the button does: the dump first, the old version back if
the new one does not start. It is on by default. Only a release whose image the release also tagged `<version>-night` goes in by itself; a
release marked breaking gets no such tag: Settings offers it with the button, and its notes say what to do first.
A release that went back is not tried again by itself. Settings → Updates switches it off and on («Update
automatically at night»), for the whole copy whichever workspace it is done in, says a release that needs steps by hand,
and after a night update says «Updated at night to X, at HH:MM». `VIKHA_AUTO_UPDATE=off` in `.env` stops it, `on` keeps it on: then the switch in Settings is shown
disabled, «Set in the copy's settings».

**Who does it.** On a copy on a server only the copy's owner, the owner of the workspace it was installed with, switches
«Update automatically at night», starts an update, changes the channel and makes workspaces; everybody else is refused.
On a copy on its own machine everybody makes workspaces, and whoever may edit the settings of their workspace switches
the night updates, starts an update and changes the channel.

**The channel: Stable or Edge.** A copy on Stable, the default, is offered and installs released versions only. A
copy on Edge follows every commit that lands on `main`: each is built and published as `edge-<short commit>` (and
`edge` names the newest), and Settings offers «Update to edge (<short commit>)» whenever that build is newer than the
running one (another commit, built later, from a product version not older). The night update installs an edge build
the same way, but only one no breaking commit since the last release reaches (its image is also tagged
`edge-<short commit>-night`); past a breaking commit, the edge builds wait for the button until the next release, and
a copy older than a breaking release always waits for it. On Stable the button starts no edge build.
The owner switches the channel in Settings → Updates, which keeps who chose it and when; switching back to Stable
offers the newest release. `VIKHA_CHANNEL=stable` or `edge` in `.env` decides it over the page's choice: Settings then
shows the switch disabled, «Set in the copy's settings». `bash upgrade.sh edge-<short commit>` installs an edge build
by command: its bundle comes from its updater image, and its plan takes every upgrade file newer than the copy's
version (each step still runs only where its own check holds). An edge build stays in the registry for a month at least,
and the newest ones however old (`.github/workflows/edge-cleanup.yml`); released versions stay for good.

The machine must be awake in those hours: a copy that is off or asleep from 02:00 to 05:00 does not update that
night. On a Mac, keep it plugged in and turn on «Prevent automatic sleeping on power adapter when the display is off»
(System Settings → Battery → Options; on a desktop Mac, System Settings → Energy); a Mac on battery sleeps through the
night. When a release that may go in at night has been out over a whole night and the copy still runs an older
version, Settings → Updates says the night update did not run and offers the button.

**By command**, from the copy's folder, with or without the updater:

```sh
bash upgrade.sh 0.5.0
```

Read the «Upgrade» section of the release's notes first: it says, by the version a copy runs, what to install first
and which steps of the breaking releases since apply. `upgrade.sh` pulls the image (and the new updater's, when the
copy runs the updater) and fetches the release's bundle, and asks the new image for its plan: the steps of
`upgrade-manifest.json` (the bundle's; a checkout's `deploy/upgrades/`) from the copy's version on, or the version it
must install first, which stops it before anything changes (`.claude/rules/versioning/upgrade-files.md`). Then it
stops the app and dumps its schema into `backups/` (`gantt-<time>-before-0.5.0.dump`), runs each step whose
read-only check holds on the copy, then its verify, and prints `not needed` for the rest. It puts the bundle's files into the folder
(`compose.yaml`, the scripts, `.env.example`, `INSTALL.md`; never `.env`, `secrets/`
or the data), runs the new `install.sh` for what the copy lacks, starts the new image and waits for `/health` to
answer `ok` with `0.5.0`, then runs the release's checks after the start. Then it writes `VIKHA_VERSION=0.5.0` into `.env`, and a one-off container moves the
updater to `0.5.0-updater` a few seconds later. If a step, the new version or a check fails, it puts the old files back,
loads that dump back, starts the previous image again and ends with exit code 4; the updater stays as it was. A
copy run from a checkout takes no bundle: the checkout is its files. Once the checkout is on a newer
version, run its `upgrade.sh` before the copy is started again. A copy made before 0.13.1 that names no
`VIKHA_DOMAIN` gets the line `VIKHA_DOMAIN=vikha-team.local` on the way, so it keeps the address it has. It prints
`upgrade: step download|backup|restart` as it goes; the updater reads those lines.

**A copy on an image built on its own machine** (`VIKHA_VERSION=local`, which a developer's
`scripts/checks/try_in_copy.py` sets) goes back to a published build by the button or by command. Its image says what
it was built from (the version label, `<version>+<commit>+changes`, or `+local` for a clean tree): the update is
planned from that version, and only a release newer than it is taken, or by the button an edge build made later, so the
copy never moves to code older than its data. The same holds for a release over an edge build, by command too. No night
update ever replaces such an image, whatever the switch says.

**The team's own settings of the containers** go into `compose.override.yaml` in the copy's folder, never into
`compose.yaml`: Compose reads it over `compose.yaml` by itself, and an update runs the copy with it from the first step
to the last, the way back included, and never changes it. If the new version does not start with it, the update goes
back as after any failed start. An update replaces `compose.yaml` with the release's. When the team edited it, the
edited file is kept beside the new one as `compose.yaml.<time>-before-<version>`, and a line of the update names it.
Edited means different from the `compose.yaml` of the bundle the folder's files came from (the version in their
`.env.example`), which the update fetches to compare; when it cannot be fetched, the file is kept too and the line says
so. A copy run from a checkout names its one compose file, so an override is not read there.

### Which kind of copy this is

A copy is one of three kinds; the folder and the line under «Updates» in Settings tell which.

| The copy                                    | Its folder holds                                      | Settings → Updates                        | Update it                                                         |
| ------------------------------------------- | ----------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------- |
| installed from the release's link           | `compose.yaml`, `upgrade.sh`, `.env` with the updater | «Update to …» when a newer release is out | the button, or `bash upgrade.sh <version>` in the folder          |
| installed from a release, updater taken out | `compose.yaml`, `upgrade.sh`, `.env` without it       | «Updated by command»                      | `bash upgrade.sh <version>` in the folder                         |
| set up by hand, run from a checkout         | `.env`, `secrets/`, the data; no `compose.yaml`       | «Updated by command»                      | `bash <checkout>/deploy/upgrade.sh <version> <the copy's folder>` |

**Give a copy of the second or third kind the button.** In its folder, unpack the bundle of the version it runs (its
`VIKHA_VERSION`) and run the installer; in a folder that already has a `.env` it adds only what the updater needs (the
three updater lines in `.env`, `secrets/updater_secret`) and an older copy's address (Update, above), in place of a
line that names none, and never changes another setting, a secret or the data; run again, it says there is nothing
to add. Then restart the copy from its folder, which starts the updater beside it:

```sh
curl -fsSL https://github.com/codestreamly/vikha/releases/download/vikha-v<version>/vikha-deploy-<version>.tar.gz | tar -xz && bash install.sh
docker compose up -d
```

From then on the copy is of the first kind: it runs from its own `compose.yaml`, no longer from a checkout, and the
button appears with the next release.

### The updater

The profile `updater` (`COMPOSE_PROFILES=updater` in `.env`) adds one container, the only one given the Docker
socket. It publishes no port and shares the network `updater` with the app alone, at `VIKHA_UPDATER_URL` (no
internal network: OrbStack may send the app's domain to its address on any of its networks); it
answers only a request that carries `secrets/updater_secret`, and only «update to `<version>`» for a published
release newer than the running one. It runs the image's own `upgrade.sh` against the copy's folder, which it sees at
the same absolute path (`VIKHA_FOLDER`), so the Docker daemon resolves the copy's bind mounts the same way. Without
the three updater lines in `.env` the copy has no updater, and Settings says to update by command.

## The time off calendar

In a copy that signs in with a Google client of its own, the team's calendar is connected on the page, in the workspace's
settings → Connections → Team calendar, by one who may edit the settings. In that client's Google Cloud project:

- turn on the Google Calendar API; until it is on, the settings say so when somebody connects;
- set the consent screen's publishing status to «In production», unless its users are «Internal»: Google ends a consent
  given to an app in «Testing» after seven days, and the calendar then has to be connected again.

Vikha then writes approved time off into that calendar and takes in what others put there, so the account needs the right
to make changes to its events; with a calendar it may only read, Vikha only reads it, and the settings say so.

Disconnecting there forgets the key and keeps the time off, and leaves the events Vikha wrote where they are; the access itself is taken away in the Google account
(myaccount.google.com → Security → third-party connections). What `.env` sets, below, wins over the settings.

With `TIME_OFF_CALENDAR_ID` in `.env`, the app only reads the team's time off from that Google calendar with the PM's
consent, given once:

1. In Google Cloud, an OAuth client of the type «Desktop app»; its JSON saved as `secrets/google-oauth-client.json`.
2. From the copy's folder, the consent, its token kept readable by the person only:

   ```sh
   (umask 077; docker compose run --rm -T --service-ports calendar-auth > secrets/google-calendar-token.part) &&
     mv secrets/google-calendar-token.part secrets/google-calendar-token.json
   ```

   The address to open appears in the terminal; after the consent in the browser the command ends and
   `secrets/google-calendar-token.json` holds the token.

3. `docker compose up -d`: the start hands both files to the app (`secret-copy`, as every secret), on macOS and Linux
   alike. Without them the chart shows no time off from the calendar (`TIME_OFF_ICS_URL` is the other source).

This consent serves the copy's first workspace, while it is that of the person `VIKHA_COPY_OWNER` in `.env` names or,
where it names nobody, the first the copy ever held. Any other connects its calendar in its settings.

## Connect an agent

An AI agent works in the copy at `https://<VIKHA_DOMAIN>/mcp`, let in by a person on the copy's own window or with a
workspace's key: the steps are in [`INSTALL.md` → Connect an AI agent](INSTALL.md#connect-an-ai-agent).

## Restore it after the volumes were lost

The tokens a workspace keeps in the database are sealed with `secrets/workspace.key`, which every start puts back
into the volume, so a dump comes back whole only beside the folder's key: restore in the same folder, or
bring the old folder back into a new one ([`INSTALL.md` → Bring back an old copy](INSTALL.md#bring-back-an-old-copy)),
which takes the key, the other secrets, the settings and the dumps, and loads the newest. In the same folder, the
newest dump of `backups/` loads into the copy's empty database as the app's role, in one transaction, the way
`scripts/restore.sh` loads one in development (`restore_into` in `backups.sh`):

```sh
docker compose up -d --wait db
bash -c 'source backups.sh; restore_into "$(docker compose ps -q db)" "$1" postgres --role=vikha' _ backups/<the newest dump>
docker compose up -d
```
