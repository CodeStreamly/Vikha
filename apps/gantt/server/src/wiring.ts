// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: reads the environment, builds every adapter and wires them into the services.
 *
 * @remarks
 * The environment, as compose.yaml and README.md give it. The workspace's settings below (the tracker, its account and
 * priorities page, the time off calendar) are moved into the first workspace on the first start and read from it
 * after that; a value set here still wins (`environment.ts`). Its tokens are sealed with the copy's key, made on the
 * first start at `VIKHA_KEY_FILE` (`CACHE_DIR`/workspace.key by default) and never put in the database. A copy whose
 * environment and team file give nothing starts empty: the first person to sign in gets a demo workspace, an invented
 * studio, and none of these settings apply to it. A copy whose workspace was deleted stays empty after a restart.
 *
 * - `ATLASSIAN_EMAIL`, `ATLASSIAN_API_TOKEN` (or `CONFLUENCE_EMAIL`, `CONFLUENCE_TOKEN`): the Atlassian account,
 *   read only. Without it the chart serves the cache and «Refresh» says why it failed.
 * - `ATLASSIAN_SITE`: the workspace's Atlassian site, e.g. https://example.atlassian.net; required with the account.
 * - `JIRA_PROJECT`: the Jira project key the chart reads; required with the account.
 * - `PRIORITIES_PAGE_ID`: the Confluence page whose table ranks the projects; without it no priorities.
 * - The team's time off: the Google Calendar API when `TIME_OFF_CALENDAR_ID` is set and `authorize-calendar` has
 *   saved the PM's consent (`GOOGLE_CALENDAR_TOKEN_FILE`, from the OAuth client in `GOOGLE_OAUTH_CLIENT_FILE`); else
 *   the secret iCal address `TIME_OFF_ICS_URL`; else only config.toml's `away` counts.
 * - `TEAM_FILE`: config.toml (people, norms, time zone), /team/config.toml by default; moved into the workspace on
 *   the first start, read from there after that.
 * - `PAYMENTS_FILE`: the PM's payments file (/finance/payments.json), read only by `import-payments`.
 * - `CACHE_DIR`: the Jira cache (/data). `STATIC_DIR`: the built page. `PORT`: 8080.
 * - `ALLOWED_HOSTS`: host names answered besides 127.0.0.1 and localhost, comma-separated.
 * - `VIKHA_BUILD`: the short commit the image was built from, answered at /health with the version (version.txt);
 *   `VIKHA_BUILT_AT`: when the image was built, shown in Settings.
 * - `VIKHA_TELEMETRY_ENDPOINT` or the standard `OTEL_EXPORTER_OTLP_*` variables: error reports also go there.
 * - `DATABASE_URL`: the Gantt's PostgreSQL; required. Migrations run at start. `DATABASE_PASSWORD_FILE`: its
 *   password, read from this file (a Docker secret) and kept out of the URL.
 * - `VIKHA_SIGN_IN_URL`: the sign-in server's Auth API as the browser reaches it (Supabase Auth, e.g.
 *   http://127.0.0.1:63221/auth/v1); without it nobody signs in and the copy answers only its own host names.
 *   `VIKHA_SIGN_IN_SERVER_URL`: the same API as this server reaches it, when that differs (from a container);
 *   `VIKHA_SIGN_IN_KEY`: its public key; `VIKHA_SIGN_IN_WAYS`: the providers the page offers, comma-separated, as the
 *   sign-in server names them (google).
 * - `VIKHA_UPDATER_URL` and `VIKHA_UPDATER_SECRET_FILE`: the copy's updater and the secret the two share; without
 *   them Settings says the copy is updated by command.
 *
 * The updater's own variables are described where it is defined, in deploy/compose.yaml (`updater`).
 */
import { readFileSync } from 'node:fs';
import { DEFAULT_PLACES, envFor, settle, value, type Env } from './environment.ts';
import type { Kysely } from 'kysely';
import type { ErrorReporter } from './application/ports.ts';
import { planEventsOver } from './application/planEvents.ts';
import { RateService } from './application/rates.ts';
import type { Door } from './application/signInPorts.ts';
import { TeamAccess } from './application/teamAccess.ts';
import { EntryService } from './application/entry.ts';
import { TrackerMatchService } from './application/trackerMatch.ts';
import { following } from './application/following.ts';
import { CopyWorkspace } from './application/workspace.ts';
import { partsFor, tasksFolder } from './parts.ts';
import { WorkspaceFolders } from './infrastructure/workspaceFolders.ts';
import { STUDIO } from './infrastructure/demo/content.ts';
import { NIGHT_TICK_MS, NightUpdates, type Night } from './application/nightUpdates.ts';
import { agentAccessOver } from './application/connections.ts';
import { UpdateService } from './application/updates.ts';
import { connect, migrate } from './infrastructure/database/connection.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbAgentAccess } from './infrastructure/database/access.ts';
import { DbMembers } from './infrastructure/database/members.ts';
import { DbAgentKeys, DbNightLog, DbRates, DbSettings } from './infrastructure/database/stores.ts';
import { NodeSecrets, SystemMoment } from './infrastructure/secrets.ts';
import { SignInService } from './application/signIn.ts';
import { SupabaseIdentities, type SupabaseAuth } from './infrastructure/supabase/identities.ts';
import { foundUp, JsonPaymentsFile, productVersion } from './infrastructure/files.ts';
import { NbuApi } from './infrastructure/nbu.ts';
import { repeat } from './infrastructure/repeat.ts';
import { CachedReleases, RegistryReleases, RELEASE_NOTES, UPDATE_GUIDE } from './infrastructure/registry.ts';
import { KeptReleaseTimes } from './infrastructure/releaseTimes.ts';
import { HttpUpdater } from './infrastructure/updaterClient.ts';
import { logLine } from './interface/log.ts';
import { serve } from './interface/server.ts';
import type { Services } from './interface/services.ts';
import { scheduleSync, startBackground } from './application/background.ts';
import { PgBossJobs, startQueues } from './infrastructure/database/jobs.ts';
import { servingUntilClosed, type Serving } from './infrastructure/shutdown.ts';

/** version.txt in the nearest folder up that holds one: the repository's root here, /app in the image. */
export const VERSION_FILE = foundUp('version.txt', import.meta.dirname);

/** The built page, when STATIC_DIR does not say. */
const PAGE = new URL('../../web/dist/', import.meta.url).pathname;

/** A switch's value (`on`, `off`), or null when unset; a RangeError for anything else. */
function switchOf(given: string): boolean | null {
  if (given === '') return null;
  if (given !== 'on' && given !== 'off') throw new RangeError(`VIKHA_AUTO_UPDATE is on or off, not ${given}`);
  return given === 'on';
}

/** The services, the database they keep to, and the PM's payments file. */
interface Wired {
  readonly services: Services;
  readonly db: Kysely<Database>;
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
  const db = connect(value(env, 'DATABASE_URL'), passwordOf(env));
  const applied = await migrate(db);
  logLine('info', `Database migrations applied: ${applied.join(', ') || 'none'}`);
  return db;
}

/** A secret's file read, trimmed; empty when no file is named. */
export function secretIn(env: Env, name: string): string {
  const file = value(env, name);
  return file === '' ? '' : readFileSync(file, 'utf8').trim();
}

/** What the night job needs from around it: the team's clock and time zone, the settings, where failures go. */
type Around = Pick<Night, 'clock' | 'settings' | 'log'> &
  Pick<Services, 'reporter'> & { readonly zoned: { zone(): string } };

/** Versions and updates: the releases (cached), and the updater when the copy has one, also run at night. */
function updatesFor(env: Env, copy: Pick<Services, 'version' | 'build'>, night: Around): UpdateService {
  const url = value(env, 'VIKHA_UPDATER_URL');
  const updater = url === '' ? null : new HttpUpdater({ url, secret: secretIn(env, 'VIKHA_UPDATER_SECRET_FILE') });
  const running = { ...copy, builtAt: value(env, 'VIKHA_BUILT_AT'), notesBase: RELEASE_NOTES, guideUrl: UPDATE_GUIDE };
  const registry = new RegistryReleases();
  const feed = new CachedReleases(registry);
  if (updater === null) return new UpdateService(running, feed, null);
  const isOnByCopy = switchOf(value(env, 'VIKHA_AUTO_UPDATE'));
  const job = new NightUpdates({ ...night, feed, updater, running: copy.version, isOnByCopy });
  repeat(NIGHT_TICK_MS, () => job.tick(), night.reporter);
  const { log, settings, clock } = night;
  const times = new KeptReleaseTimes(registry, night.zoned);
  return new UpdateService(running, feed, { updater, log, isOnByCopy, settings, times, clock });
}

/** Where the sign-in server is, by the environment; null when it names none. */
export function signInAuth(env: Env): SupabaseAuth | null {
  const browser = value(env, 'VIKHA_SIGN_IN_URL');
  if (browser === '') return null;
  const ways = value(env, 'VIKHA_SIGN_IN_WAYS')
    .split(',')
    .map((way) => way.trim());
  const server = value(env, 'VIKHA_SIGN_IN_SERVER_URL', browser);
  return { browser, server, key: value(env, 'VIKHA_SIGN_IN_KEY'), ways: ways.filter((way) => way !== '') };
}

/** Sign-in over the sign-in server the environment names; null, and the copy served on its own host names only, without one. */
export function signInFor(env: Env, door: Door): SignInService | null {
  const auth = signInAuth(env);
  return auth === null ? null : new SignInService(new SupabaseIdentities(auth), new NodeSecrets(), door);
}

/** The copy's workspace over its database, its task copy and the invented studio a demo is filled with. */
async function copyOver(given: Env, db: Kysely<Database>): Promise<CopyWorkspace> {
  const { store, workspace } = await settle(given, db);
  return CopyWorkspace.open(
    {
      store,
      files: new WorkspaceFolders(tasksFolder(given)),
      demo: STUDIO,
      members: new DbMembers(db),
      partsOf: (held) => partsFor({ env: given, db, store }, held),
      say: (line) => {
        logLine('info', line);
      },
    },
    workspace,
  );
}

/**
 * The services over the copy's workspace: the plan, the money and the procurements are always the workspace's held
 * now, so a demo made or a workspace deleted is served at once.
 *
 * @remarks
 * The night updates and the rates read the clock and zone of the workspace held at each moment, too.
 */
function servicesOver(env: Env, db: Kysely<Database>, around: Pick<Services, 'reporter' | 'workspace'>): Services {
  const { reporter, workspace } = around;
  const copy = { version: productVersion(VERSION_FILE), build: value(env, 'VIKHA_BUILD') };
  const settings = new DbSettings(db);
  const access = { store: new DbAgentAccess(db), secrets: new NodeSecrets(), moment: new SystemMoment() };
  const night = { clock: workspace.clock(), zoned: following(workspace), settings, log: new DbNightLog(db), reporter };
  return {
    get plan() {
      return workspace.parts().plans;
    },
    planEvents: planEventsOver(workspace, settings),
    get money() {
      return workspace.parts().money;
    },
    get costs() {
      return workspace.parts().costs;
    },
    settings,
    rates: new RateService(new NbuApi(), new DbRates(db), workspace.clock()),
    updates: updatesFor(env, copy, night),
    ...copy,
    reporter,
    agentKeys: new DbAgentKeys(db),
    ...agentAccessOver(access),
    signIn: signInFor(env, workspace),
    team: new TeamAccess(workspace, new DbMembers(db)),
    entry: new EntryService(workspace),
    match: new TrackerMatchService(workspace),
    workspace,
  };
}

/** Every adapter and service, over the database (migrated first). */
export async function wire(given: Env, reporter: ErrorReporter): Promise<Wired> {
  if (value(given, 'DATABASE_URL') === '') throw new Error('DATABASE_URL is not set');
  const db = await database(given);
  const workspace = await copyOver(given, db);
  return {
    services: servicesOver(given, db, { reporter, workspace }),
    db,
    env: envFor(given, workspace.held()),
    paymentsFile: new JsonPaymentsFile(value(given, 'PAYMENTS_FILE', DEFAULT_PLACES.payments)),
  };
}

/** The sync in the background over the workspace held now, its schedule following each change of the workspace. */
async function syncing(jobs: PgBossJobs, services: Services): Promise<void> {
  const { workspace, reporter } = services;
  const plans = following(workspace);
  await startBackground({ jobs, plans, reporter, tracker: workspace.parts().tracker });
  workspace.watch((parts) => scheduleSync({ jobs, plans, tracker: parts.tracker }));
}

/** Wire everything and serve on the environment's port; reports go to the reporter; the queues and database close after it. */
export async function start(env: Env, reporter: ErrorReporter): Promise<Serving> {
  const hosts = value(env, 'ALLOWED_HOSTS')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host !== '');
  const { services, db } = await wire(env, reporter);
  const boss = await startQueues(value(env, 'DATABASE_URL'), passwordOf(env), reporter);
  await syncing(new PgBossJobs(boss), services);
  const site = { static: value(env, 'STATIC_DIR', PAGE), hosts: new Set(hosts) };
  const server = await serve(services, site, Number(value(env, 'PORT', '8080')));
  return servingUntilClosed(server, [() => boss.stop(), () => db.destroy()], reporter);
}
