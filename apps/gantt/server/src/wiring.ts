// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: reads the environment, builds every adapter and wires them into the services.
 *
 * @remarks
 * The environment, as compose.yaml and README.md give it:
 *
 * - `ATLASSIAN_EMAIL`, `ATLASSIAN_API_TOKEN` (or `CONFLUENCE_EMAIL`, `CONFLUENCE_TOKEN`): the Atlassian account,
 *   read only. Without it the chart serves the cache and «Refresh» says why it failed.
 * - `ATLASSIAN_SITE`: the workspace's Atlassian site, e.g. https://example.atlassian.net; required with the account.
 * - `JIRA_PROJECT`: the Jira project key the chart reads; required with the account.
 * - `PRIORITIES_PAGE_ID`: the Confluence page whose table ranks the projects; without it no priorities.
 * - The team's time off: the Google Calendar API when `TIME_OFF_CALENDAR_ID` is set and `authorize-calendar` has
 *   saved the PM's consent (`GOOGLE_CALENDAR_TOKEN_FILE`, from the OAuth client in `GOOGLE_OAUTH_CLIENT_FILE`); else
 *   the secret iCal address `TIME_OFF_ICS_URL`; else only config.toml's `away` counts.
 * - `TEAM_FILE`: config.toml (people, norms, time zone), /team/config.toml by default.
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
import { existsSync, readFileSync } from 'node:fs';
import type { Kysely } from 'kysely';
import { CostsService, PaymentsService, type Books } from './application/money.ts';
import type { ErrorReporter, TaskSource, Priorities, TeamFile, TimeOffCalendar } from './application/ports.ts';
import { RateService } from './application/rates.ts';
import { PlanService } from './application/refresh.ts';
import { NIGHT_TICK_MS, NightUpdates, type Night } from './application/nightUpdates.ts';
import { agentAccessOver } from './application/connections.ts';
import { UpdateService } from './application/updates.ts';
import { JiraCache } from './infrastructure/atlassian/cache.ts';
import { trackerSources, type TrackerAccount } from './infrastructure/atlassian/sources.ts';
import { GoogleCalendar } from './infrastructure/calendar/google.ts';
import { IcsCalendar } from './infrastructure/calendar/ics.ts';
import { GoogleToken } from './infrastructure/calendar/token.ts';
import { DbCosts } from './infrastructure/database/costs.ts';
import { connect, migrate } from './infrastructure/database/connection.ts';
import { DbPayments } from './infrastructure/database/payments.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbAgentAccess } from './infrastructure/database/access.ts';
import { DbAgentKeys, DbNightLog, DbRates, DbSettings } from './infrastructure/database/stores.ts';
import { NodeSecrets, SystemMoment } from './infrastructure/secrets.ts';
import { SignInService } from './application/signIn.ts';
import { SupabaseIdentities, type SupabaseAuth } from './infrastructure/supabase/identities.ts';
import { foundUp, JsonPaymentsFile, productVersion, SystemClock, TomlTeamFile } from './infrastructure/files.ts';
import { NbuApi } from './infrastructure/nbu.ts';
import { repeat } from './infrastructure/repeat.ts';
import { CachedReleases, RegistryReleases, RELEASE_NOTES, UPDATE_GUIDE } from './infrastructure/registry.ts';
import { KeptReleaseTimes } from './infrastructure/releaseTimes.ts';
import { HttpUpdater } from './infrastructure/updaterClient.ts';
import { logLine } from './interface/log.ts';
import { serve } from './interface/server.ts';
import type { Services } from './interface/services.ts';
import { startBackground } from './application/background.ts';
import { PgBossJobs, startQueues } from './infrastructure/database/jobs.ts';
import { servingUntilClosed, type Serving } from './infrastructure/shutdown.ts';

/** The environment the server reads. */
export type Env = Readonly<Record<string, string | undefined>>;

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
}

/** The variable's value, or the default when it is unset or empty. */
export function value(env: Env, name: string, otherwise = ''): string {
  const given = env[name];
  return given === undefined || given === '' ? otherwise : given;
}

/** The site, without a slash at its end. */
function siteOf(env: Env): string {
  return value(env, 'ATLASSIAN_SITE').replace(/\/+$/u, '');
}

/** The tracker's account and project, or null when any of the four settings is missing. */
function accountOf(env: Env): TrackerAccount | null {
  const email = value(env, 'ATLASSIAN_EMAIL', value(env, 'CONFLUENCE_EMAIL'));
  const token = value(env, 'ATLASSIAN_API_TOKEN', value(env, 'CONFLUENCE_TOKEN'));
  const [site, project] = [siteOf(env), value(env, 'JIRA_PROJECT')];
  return [email, token, site, project].includes('') ? null : { site, email, token, project };
}

/** Jira mirrored into the cache, and the priorities page, when the account is set; else the cache alone. */
export function atlassian(env: Env, zone: string): readonly [TaskSource, Priorities | null] {
  const cache = new JiraCache(`${value(env, 'CACHE_DIR', '/data')}/jira`);
  const page = value(env, 'PRIORITIES_PAGE_ID');
  return trackerSources(accountOf(env), { cache, page }, zone);
}

/** Where the PM's consent to read the calendars is kept. */
export function tokenFile(env: Env): string {
  return value(env, 'GOOGLE_CALENDAR_TOKEN_FILE', '/secrets/google-calendar-token.json');
}

/** The API when the PM has given consent, else the iCal address, else none. */
export function timeOffCalendar(env: Env, zone: string): TimeOffCalendar | null {
  const [calendarId, ics, token] = [value(env, 'TIME_OFF_CALENDAR_ID'), value(env, 'TIME_OFF_ICS_URL'), tokenFile(env)];
  if (calendarId !== '' && existsSync(token)) return new GoogleCalendar(calendarId, new GoogleToken(token), zone);
  return ics === '' ? null : new IcsCalendar(ics, zone);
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

/** The plan's use case over the database and the environment's sources, and the team's time zone. */
function planOver(env: Env, db: Kysely<Database>, team: TomlTeamFile): Books & { readonly zone: string } {
  const zone = team.readNow().timezone;
  const clock = new SystemClock(zone);
  const [tasks, priorities] = atlassian(env, zone);
  const site = siteOf(env);
  const payments = new DbPayments(db);
  const plans = new PlanService({
    tasks,
    team,
    payments,
    clock,
    priorities,
    calendar: timeOffCalendar(env, zone),
    costs: new DbCosts(db),
    taskUrlBase: site === '' ? '' : `${site}/browse/`,
  });
  return { payments, plans, clock, zone };
}

/** A secret's file read, trimmed; empty when no file is named. */
export function secretIn(env: Env, name: string): string {
  const file = value(env, name);
  return file === '' ? '' : readFileSync(file, 'utf8').trim();
}

/** What the night job needs from around it: the team's clock and time zone, the settings, where failures go. */
type Around = Pick<Night, 'clock' | 'settings' | 'log'> & Pick<Services, 'reporter'> & { readonly zone: string };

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
  const times = new KeptReleaseTimes(registry, night.zone);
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
export function signInFor(env: Env, team: TeamFile): SignInService | null {
  const auth = signInAuth(env);
  return auth === null ? null : new SignInService(new SupabaseIdentities(auth), new NodeSecrets(), team);
}

/** Every adapter and service, over the database (migrated first). */
export async function wire(env: Env, reporter: ErrorReporter): Promise<Wired> {
  if (value(env, 'DATABASE_URL') === '') throw new Error('DATABASE_URL is not set');
  const db = await database(env);
  const team = new TomlTeamFile(value(env, 'TEAM_FILE', '/team/config.toml'));
  const books = planOver(env, db, team);
  const copy = { version: productVersion(VERSION_FILE), build: value(env, 'VIKHA_BUILD') };
  const settings = new DbSettings(db);
  const access = { store: new DbAgentAccess(db), secrets: new NodeSecrets(), moment: new SystemMoment() };
  const services: Services = {
    plan: books.plans,
    settings,
    money: new PaymentsService(books),
    rates: new RateService(new NbuApi(), new DbRates(db), books.clock),
    costs: new CostsService(new DbCosts(db), books),
    updates: updatesFor(env, copy, { ...books, settings, log: new DbNightLog(db), reporter }),
    ...copy,
    reporter,
    agentKeys: new DbAgentKeys(db),
    ...agentAccessOver(access),
    signIn: signInFor(env, team),
  };
  return { services, db, paymentsFile: new JsonPaymentsFile(value(env, 'PAYMENTS_FILE', '/finance/payments.json')) };
}

/** Wire everything and serve on the environment's port; reports go to the reporter; the queues and database close after it. */
export async function start(env: Env, reporter: ErrorReporter): Promise<Serving> {
  const hosts = value(env, 'ALLOWED_HOSTS')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host !== '');
  const { services, db } = await wire(env, reporter);
  const boss = await startQueues(value(env, 'DATABASE_URL'), passwordOf(env), reporter);
  const jobs = new PgBossJobs(boss);
  await startBackground({ jobs, plans: services.plan, reporter, isTrackerSet: accountOf(env) !== null });
  const site = { static: value(env, 'STATIC_DIR', PAGE), hosts: new Set(hosts) };
  const server = await serve(services, site, Number(value(env, 'PORT', '8080')));
  return servingUntilClosed(server, [() => boss.stop(), () => db.destroy()], reporter);
}
