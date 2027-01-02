// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: reads the environment, builds every adapter and wires them into the services.
 *
 * @remarks
 * The environment, as compose.yaml and README.md give it. The workspace's settings below (the tracker, its account and
 * priorities page, the time off calendar) are moved into the first workspace on the first start and read from it
 * after that; a value set here still wins (`environment.ts`). Its tokens are sealed with the copy's key, made on the
 * first start at `VIKHA_KEY_FILE` (`CACHE_DIR`/workspace.key by default) and never put in the database. Where no disk
 * lasts, `VIKHA_KEY` gives the key (32 bytes in base64) and `VIKHA_KEY_FILE` is `none`: a start without the key stops. A
 * copy whose environment and team file give nothing starts empty: the first person to come in makes its first workspace,
 * and none of these settings apply to it. A copy whose workspace was deleted stays empty after a restart.
 *
 * - `ATLASSIAN_EMAIL`, `ATLASSIAN_API_TOKEN` (or `CONFLUENCE_EMAIL`, `CONFLUENCE_TOKEN`): the Atlassian account,
 *   read only. Without it the chart serves the cache and «Refresh» says why it failed.
 * - `ATLASSIAN_SITE`: the workspace's Atlassian site, e.g. https://example.atlassian.net; required with the account.
 * - `JIRA_PROJECT`: the keys of the Jira projects the chart reads, comma-separated, or `*` for every one the account
 *   may see; required with the account.
 * - `PRIORITIES_PAGE_ID`: the Confluence page whose table ranks the projects; without it no priorities.
 * - The team's time off: the Google Calendar API when `TIME_OFF_CALENDAR_ID` is set and `authorize-calendar` has
 *   saved the PM's consent (`GOOGLE_CALENDAR_TOKEN_FILE`, from the OAuth client in `GOOGLE_OAUTH_CLIENT_FILE`); else
 *   the secret iCal address `TIME_OFF_ICS_URL`; else only config.toml's `away` counts.
 * - `TEAM_FILE`: config.toml (people, norms, time zone), /team/config.toml by default; moved into the workspace on
 *   the first start, read from there after that.
 * - `PAYMENTS_FILE`: the PM's payments file (/finance/payments.json), read only by `import-payments`.
 * - `CACHE_DIR`: the folder the tracker's tasks are read from (/data); one that does not last is filled again from the
 *   database. `STATIC_DIR`: the built page. `PORT`: 8080.
 * - `ALLOWED_HOSTS`: host names answered besides 127.0.0.1 and localhost, comma-separated; the first public one is the
 *   copy's main address. `*.` before one of them (`vikha.local,*.vikha.local`) opens each workspace at its own
 *   address under it (`domain/copyHosts.ts`), where every such name reaches this copy.
 * - `VIKHA_LOCK_LOGIN`, `VIKHA_LOCK_PASSWORD`: one login and password the browser asks for before anything of the copy
 *   (`interface/lock.ts`); none by default, both or neither, the password of 20 characters or more. `/health` then names
 *   no version to who has not given them, so a copy with an updater of its own is not given a lock.
 * - `VIKHA_SIGN_UP`: `open` lets in anybody a way of signing in vouches for, to make workspaces of their own, as the
 *   hosted Vikha does (#394); `invited`, the default, only those a workspace invited.
 * - `VIKHA_COPY_OWNER`: the email of the account whose the copy is, whichever workspaces it holds; an open sign-up needs
 *   it. By default the copy is its first workspace's owner's.
 * - `WORKSPACE_ADDRESSES`: `local` leaves out such a pattern under a public name (`domain/hostPatterns.ts`); `all`, the
 *   default, takes every one listed.
 * - `VIKHA_PORT`: the port a person opens the copy at on its own machine, `PORT` by default. From it and
 *   `ALLOWED_HOSTS` comes the one address registered at Google with the copy's own client (`domain/copyAddress.ts`).
 * - `VIKHA_BUILD`: the short commit the image was built from, answered at /health with the version (version.txt);
 *   `VIKHA_BUILT_AT`: when the image was built, shown in Settings. `VIKHA_CHECKOUT_LOG`: git's log of the checkout the
 *   development copy runs, which then says the version after the last release, that commit and when it was loaded.
 * - `VIKHA_TELEMETRY_ENDPOINT` or the standard `OTEL_EXPORTER_OTLP_*` variables: error reports also go there.
 * - `DATABASE_URL`: the Gantt's PostgreSQL; required. Migrations run at start. `DATABASE_PASSWORD_FILE`: its
 *   password, read from this file (a Docker secret) and kept out of the URL.
 * - `VIKHA_SIGN_IN_URL`: the sign-in server's Auth API as the browser reaches it (Supabase Auth, e.g.
 *   http://127.0.0.1:63221/auth/v1); without it nobody signs in and the copy answers only its own host names.
 *   `VIKHA_SIGN_IN_SERVER_URL`: the same API as this server reaches it, when that differs (from a container);
 *   `VIKHA_SIGN_IN_KEY`: its public key; `VIKHA_SIGN_IN_WAYS`: the providers the page offers, comma-separated, as the
 *   sign-in server names them (google).
 * - `VIKHA_UPDATER_URL` and `VIKHA_UPDATER_SECRET_FILE`: the copy's updater and the secret the two share; without
 *   them Settings says the copy is updated by command. `VIKHA_AUTO_UPDATE` (on, off) decides the night updates and
 *   `VIKHA_CHANNEL` (stable, edge) the update channel over Settings' choice (#374).
 *
 * The updater's own variables are described where it is defined, in deploy/compose.yaml (`updater`).
 */
import { readFileSync } from 'node:fs';
import { DEFAULT_PLACES, envFor, portOf, sealerOf, value, type Env } from './environment.ts';
import type { Kysely } from 'kysely';
import { BackupService } from './application/backup.ts';
import { heldClock } from './application/copyParts.ts';
import type { ChannelStore, ErrorReporter, NightSwitchStore } from './application/ports.ts';
import { RateService } from './application/rates.ts';
import { following } from './application/following.ts';
import { NIGHT_TICK_MS, NightUpdates, type Night } from './application/nightUpdates.ts';
import { UpdateService } from './application/updates.ts';
import type { CopyWorkspace } from './application/workspace.ts';
import type { Build } from './domain/channels.ts';
import { DbAgentWorkspaces } from './infrastructure/database/agentWorkspaces.ts';
import { onceThere } from './infrastructure/database/away.ts';
import { DbChanges, listenerAt } from './infrastructure/database/changes.ts';
import { PgDumpFiles } from './infrastructure/dataFiles.ts';
import { DbBackups } from './infrastructure/database/backups.ts';
import { connect, databaseAt } from './infrastructure/database/connection.ts';
import { migrateAt } from './infrastructure/database/migrating.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbWorkspaceAddresses } from './infrastructure/database/workspaceAddresses.ts';
import { DbRates } from './infrastructure/database/rates.ts';
import { DbChannel, DbNightLog, DbNightSwitch } from './infrastructure/database/stores.ts';
import { hostsOf, lockOf, ownSignIn, signInSetupFor, signUpOf } from './copySignIn.ts';
import { namedOver, servicesOf, type CopyWide } from './served.ts';
import { copyOver, ServedCopy } from './servedCopy.ts';
import { foundUp, JsonPaymentsFile } from './infrastructure/files.ts';
import { FrankfurterRates } from './infrastructure/frankfurter.ts';
import { NodeSecrets, SystemMoment } from './infrastructure/secrets.ts';
import { repeat } from './infrastructure/repeat.ts';
import { CachedBuilds } from './infrastructure/imageBuilds.ts';
import { CachedReleases, COMMITS, RegistryReleases, RELEASE_NOTES, UPDATE_GUIDE } from './infrastructure/registry.ts';
import { KeptReleaseTimes } from './infrastructure/releaseTimes.ts';
import { HttpUpdater } from './infrastructure/updaterClient.ts';
import { logLine } from './interface/log.ts';
import { serve } from './interface/server.ts';
import type { Services } from './interface/services.ts';
import { startFollowing } from './application/background.ts';
import { CalendarConnecting } from './application/calendarConnecting.ts';
import { Queues, startQueues } from './infrastructure/database/jobs.ts';
import { channelBy, nightSwitchBy, runningBuild } from './updateEnvironment.ts';
import { servingUntilClosed, type Serving } from './infrastructure/shutdown.ts';

/** version.txt in the nearest folder up that holds one: the repository's root here, /app in the image. */
export const VERSION_FILE = foundUp('version.txt', import.meta.dirname);

/** The built page, when STATIC_DIR does not say. */
const PAGE = new URL('../../web/dist/', import.meta.url).pathname;

/** The services of the copy's first workspace and of each one it serves, the database they keep to, the payments file. */
interface Wired {
  readonly services: Services;
  readonly served: ServedCopy;
  readonly db: Kysely<Database>;
  /** The changes told in the database, not heard until opened. */
  readonly changes: DbChanges;
  readonly paymentsFile: JsonPaymentsFile;
  /** The environment the workspace held at the start is run with (`envFor`). */
  readonly env: Env;
}

/** The database's password, read from the secret's file when one is given. */
function passwordOf(env: Env): string | null {
  const secret = value(env, 'DATABASE_PASSWORD_FILE');
  return secret === '' ? null : readFileSync(secret, 'utf8').trim();
}

/** The database, its password read from the secret's file when one is given, migrated. */
async function database(env: Env): Promise<Kysely<Database>> {
  const [url, password] = [value(env, 'DATABASE_URL'), passwordOf(env)];
  const applied = await onceThere(() => migrateAt(url, password));
  logLine('info', `Database migrations applied: ${applied.join(', ') || 'none'}`);
  return connect(url, password);
}

/** A secret's file read, trimmed; empty when no file is named. */
export function secretIn(env: Env, name: string): string {
  const file = value(env, name);
  return file === '' ? '' : readFileSync(file, 'utf8').trim();
}

/** What the updates need from around them: the team's clock and time zone, the copy's own stores, where failures go. */
interface Around extends Pick<Night, 'clock' | 'log'>, Pick<Services, 'reporter'> {
  readonly zoned: { zone(): string };
  readonly channels: ChannelStore;
  readonly switches: NightSwitchStore;
}

/** Versions and updates: the releases (cached), and the updater when the copy has one, also run at night. */
function updatesFor(env: Env, copy: Build, around: Around): UpdateService {
  const url = value(env, 'VIKHA_UPDATER_URL');
  const updater = url === '' ? null : new HttpUpdater({ url, secret: secretIn(env, 'VIKHA_UPDATER_SECRET_FILE') });
  const running = {
    ...copy,
    notesBase: RELEASE_NOTES,
    commitBase: COMMITS,
    guideUrl: UPDATE_GUIDE,
  };
  const registry = new RegistryReleases();
  const feed = new CachedReleases(registry);
  if (updater === null) return new UpdateService(running, feed, null);
  const { log, clock, zoned, channels, switches, reporter } = around;
  const channel = { byCopy: channelBy(env), store: channels };
  const night = { byCopy: nightSwitchBy(env), store: switches };
  const button = { updater, log, clock, channel, night, builds: new CachedBuilds(registry) };
  const job = new NightUpdates({ ...button, feed, running });
  repeat(NIGHT_TICK_MS, () => job.tick(), reporter);
  return new UpdateService(running, feed, { ...button, times: new KeptReleaseTimes(registry, zoned) });
}

/** The official rates over the clock of the copy's first workspace, read only once somebody asks for a rate. */
function ratesOver(db: Kysely<Database>, reporter: ErrorReporter, first: () => CopyWorkspace): RateService {
  const clock = { today: () => heldClock(first()).today() };
  const around = { clock, moment: new SystemMoment(), reporter };
  return new RateService({ source: new FrankfurterRates(), cache: new DbRates(db), ...around });
}

/**
 * What the copy shares across its workspaces: the version, its sign-in's setup, the rates, and the updates over its
 * first workspace's clock.
 */
function copyWide(
  env: Env,
  db: Kysely<Database>,
  around: Pick<Services, 'reporter' | 'workspace' | 'signInSetup' | 'rates'>,
): CopyWide {
  const { reporter, workspace, signInSetup, rates } = around;
  const copy = runningBuild(env, { versionFile: VERSION_FILE, started: new Date() });
  const clock = heldClock(workspace);
  const stores = { log: new DbNightLog(db), channels: new DbChannel(db), switches: new DbNightSwitch(db) };
  const updates = updatesFor(env, copy, { ...stores, clock, zoned: following(workspace), reporter });
  const { version, build } = copy;
  const own = { names: sealerOf(env), moment: new SystemMoment(), ...signUpOf(env) };
  const files = new PgDumpFiles(databaseAt(value(env, 'DATABASE_URL'), passwordOf(env)));
  const backup = new BackupService({ files, log: new DbBackups(db), moment: own.moment });
  return { version, build, reporter, rates, updates, backup, signInSetup, ...own };
}

/**
 * Every adapter and service, over the database (migrated first): each workspace's services, and the first's.
 *
 * @remarks
 * The night updates and the rates follow the clock of the copy's first workspace: they are the copy's, not a
 * workspace's.
 */
export async function wire(given: Env, reporter: ErrorReporter): Promise<Wired> {
  if (value(given, 'DATABASE_URL') === '') throw new Error('DATABASE_URL is not set');
  const db = await database(given);
  const own = await ownSignIn(given, db, reporter);
  const rates = ratesOver(db, reporter, () => workspaces.first());
  const changes = new DbChanges(() => listenerAt(value(given, 'DATABASE_URL'), passwordOf(given)));
  const workspaces = await copyOver(given, db, { own, rates, feed: changes, reporter });
  const signInSetup = signInSetupFor(given, db, { own, reporter });
  const wide = copyWide(given, db, { reporter, workspace: workspaces.first(), signInSetup, rates });
  const named = namedOver(db, workspaces);
  const connecting = new CalendarConnecting({ secrets: new NodeSecrets(), moment: new SystemMoment(), reporter });
  const around = { env: given, db, wide, named, feed: changes, own, connecting };
  const make = (workspace: CopyWorkspace): Services => servicesOf(around, workspace);
  const found = { agents: new DbAgentWorkspaces(db), addresses: new DbWorkspaceAddresses(db) };
  const served = new ServedCopy(workspaces, make, found);
  return {
    services: served.first(),
    served,
    db,
    changes,
    env: envFor(given, workspaces.first().held()),
    paymentsFile: new JsonPaymentsFile(value(given, 'PAYMENTS_FILE', DEFAULT_PLACES.payments)),
  };
}

/**
 * Wire everything and serve on the environment's port; reports go to the reporter; the queues and database close after it.
 *
 * @remarks
 * The sync in the background runs over the copy's first workspace and follows each change of it; the others are pulled
 * when their people press «Refresh», until each workspace gets its own schedule.
 */
export async function start(env: Env, reporter: ErrorReporter): Promise<Serving> {
  const { services, served, db, changes } = await wire(env, reporter);
  await onceThere(() => changes.open());
  const queues = new Queues(() => onceThere(() => startQueues(value(env, 'DATABASE_URL'), passwordOf(env), reporter)));
  await startFollowing(services.workspace, { jobs: queues.jobs, reporter });
  const site = { static: value(env, 'STATIC_DIR', PAGE), hosts: new Set(hostsOf(env)), lock: lockOf(env) };
  logLine('info', `A login and a password before the whole copy: ${site.lock === null ? 'none' : 'asked'}`);
  const server = await serve(served, site, portOf(env));
  const steps = [() => changes.close(), () => queues.stop(), () => db.destroy()];
  const ending = (): void => {
    changes.end();
  };
  return { ...servingUntilClosed(server, steps, reporter), ending };
}
