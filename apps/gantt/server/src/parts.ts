// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What follows each of the copy's workspaces, built over its environment and the database: the tasks and
 * priorities, the time off calendar, the team, the plan and the money.
 *
 * @remarks
 * Made again by the composition root each time a workspace changes (`application/workspace.ts`), so a demo made or a
 * workspace deleted is served without a restart. Each workspace keeps its task copy in its own folder.
 */
import { existsSync } from 'node:fs';
import type { Kysely } from 'kysely';
import {
  accountOf,
  copyEnv,
  DEFAULT_PLACES,
  envFor,
  envWith,
  fixedBy,
  shapeFor,
  teamFor,
  value,
  type Env,
} from './environment.ts';
import { CostsService } from './application/costs.ts';
import { PaymentsService } from './application/money.ts';
import type { CalendarSources } from './application/calendarReading.ts';
import { connectedCalendar } from './application/connectedCalendar.ts';
import type {
  CalendarAccounts,
  ErrorReporter,
  Priorities,
  TaskSource,
  TeamSource,
  TimeOffCalendar,
} from './application/ports.ts';
import { ProfilesService } from './application/profiles.ts';
import { ProjectsService } from './application/projectChanges.ts';
import type { PlanSources } from './application/planSources.ts';
import { PlanService } from './application/refresh.ts';
import type { Parts } from './application/copyParts.ts';
import { keptCalendar } from './domain/connectedCalendar.ts';
import { holidaysIn } from './domain/holidaysSaved.ts';
import { originOf, type Workspace } from './domain/workspace.ts';
import { JiraCache } from './infrastructure/atlassian/cache.ts';
import type { TrackerShape } from './infrastructure/atlassian/shape.ts';
import type { Fixed } from './domain/settingsRunning.ts';
import { DemoTracker } from './infrastructure/demo/tracker.ts';
import { TRACKER_NAME } from './infrastructure/atlassian/mirror.ts';
import { trackerSources, type TrackerAccount } from './infrastructure/atlassian/sources.ts';
import { GoogleCalendar } from './infrastructure/calendar/google.ts';
import { IcsCalendar } from './infrastructure/calendar/ics.ts';
import { GoogleToken, savedConsent } from './infrastructure/calendar/token.ts';
import { tellChanged } from './infrastructure/database/changes.ts';
import { DbCosts } from './infrastructure/database/costs.ts';
import { DbDecisions } from './infrastructure/database/decisions.ts';
import { DbPayments } from './infrastructure/database/payments.ts';
import { DbProfiles } from './infrastructure/database/profiles.ts';
import { DbProjects } from './infrastructure/database/projects.ts';
import { DbCards } from './infrastructure/database/personCards.ts';
import { DbNotes } from './infrastructure/database/personNotes.ts';
import { DbTakenEvents } from './infrastructure/database/takenEvents.ts';
import { DbTimeOff } from './infrastructure/database/timeOff.ts';
import { scopeFor } from './infrastructure/database/queries.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbWork } from './infrastructure/database/work.ts';
import { DbTeam } from './infrastructure/database/team.ts';
import type { DbWorkspaces } from './infrastructure/database/workspaces.ts';
import type { WorkspaceFolders } from './infrastructure/workspaceFolders.ts';
import { SystemClock } from './infrastructure/files.ts';

/** The folder under which each workspace keeps its task copy: `CACHE_DIR`/jira. */
export function tasksRoot(env: Env): string {
  return `${value(env, 'CACHE_DIR', DEFAULT_PLACES.data)}/jira`;
}

/** Where a workspace's task copy is kept, and the shape of its tracker's items. */
interface TaskCopy {
  readonly folder: string;
  readonly shape: TrackerShape;
}

/** Jira mirrored into the workspace's task copy, and the priorities page, when the account is set; else the copy alone. */
export function atlassian(env: Env, zone: string, copy: TaskCopy): readonly [TaskSource, Priorities | null] {
  const cache = new JiraCache(copy.folder);
  const page = value(env, 'PRIORITIES_PAGE_ID');
  return trackerSources(accountOf(env), { cache, page, shape: copy.shape }, zone);
}

/** Where the PM's consent to read the calendars is kept. */
export function tokenFile(env: Env): string {
  return value(env, 'GOOGLE_CALENDAR_TOKEN_FILE', '/secrets/google-calendar-token.json');
}

/**
 * The consent a workspace may read its calendar with: the copy's, kept in its token file, for the copy's first only.
 *
 * @security A workspace beside the copy's first never reads a calendar through the consent the copy's PM gave.
 */
export function calendarConsent(env: Env, isFirst: boolean): string | null {
  return isFirst ? tokenFile(env) : null;
}

/**
 * The API when the workspace may use a consent that was given, else the iCal address, else none.
 *
 * @knownIssue defect - an iCal address typed in the workspace's settings is kept as a calendar's id and never read (#467)
 */
export function timeOffCalendar(env: Env, zone: string, consent: string | null): TimeOffCalendar | null {
  const [calendarId, ics] = [value(env, 'TIME_OFF_CALENDAR_ID'), value(env, 'TIME_OFF_ICS_URL')];
  if (calendarId !== '' && consent !== null && existsSync(consent)) {
    return new GoogleCalendar(calendarId, new GoogleToken(savedConsent(consent)), zone);
  }
  return ics === '' ? null : new IcsCalendar(ics, zone);
}

/** Where a task opens in the tracker: its site's `/browse/` address, empty while no account of one is connected. */
export function browseBase(account: TrackerAccount | null): string {
  return account === null ? '' : `${account.site}/browse/`;
}

/**
 * Where the workspace's tasks and priorities come from: a demo's invented tracker, laid out for the day it is read on;
 * else Jira over the environment's account, or its task copy alone.
 */
function taskSources(env: Env, held: Held, zone: string): readonly [TaskSource, Priorities | null] {
  const { workspace, folder } = held;
  if (workspace === null || originOf(workspace.settings) !== 'demo') {
    return atlassian(env, zone, { folder, shape: shapeFor(workspace) });
  }
  const tracker = new DemoTracker(new SystemClock(zone));
  return [tracker, tracker];
}

/** The name of the tracker the tasks are pulled from: Jira's when its account is set or the demo stands in for it; null for none. */
export function trackerOf(env: Env, tasks: TaskSource): string | null {
  return accountOf(env) !== null || tasks instanceof DemoTracker ? TRACKER_NAME : null;
}

/**
 * The copy's environment, its database, its workspaces' store, their task copies and the accounts let in to their
 * calendars with the copy's client as it is now, and where what fails apart from any request is told: what every
 * workspace's parts are built over; and whether the environment may speak for the workspace, which only the copy's
 * first may.
 */
interface Ground {
  readonly env: Env;
  readonly db: Kysely<Database>;
  readonly store: DbWorkspaces;
  readonly folders: WorkspaceFolders;
  readonly accounts: () => CalendarAccounts | null;
  readonly reporter: ErrorReporter;
  readonly isFirst: boolean;
}

/** A workspace (none: an empty copy) and the folder of its task copy. */
interface Held {
  readonly workspace: Workspace | null;
  readonly folder: string;
}

/** What the workspace runs with: itself, its environment, its team, and the settings the environment sets for it. */
interface RunWith {
  readonly workspace: Workspace | null;
  readonly env: Env;
  readonly team: TeamSource;
  readonly fixed: Fixed;
}

/**
 * What the workspace runs with: the copy's first as the environment and the team file set it, when drafted from them;
 * any other only as it keeps itself, so the copy's tracker account and team file never reach a workspace beside it.
 */
function runWith({ env: given, db, store, isFirst }: Ground, workspace: Workspace | null): RunWith {
  if (isFirst || workspace === null) {
    const env = envFor(given, workspace);
    return { workspace, env, team: teamFor(env, { store, workspace }, db), fixed: fixedBy(given, workspace) };
  }
  return { workspace, env: envWith(copyEnv(given), workspace), team: new DbTeam(db, workspace.id), fixed: {} };
}

/** What a plan has only of a workspace, from these stores: its projects, its tasks' statuses and types, its public holidays. */
function ownOf(workspace: Workspace | null, stores: { projects: DbProjects; work: DbWork }): Partial<PlanSources> {
  return workspace === null ? {} : { ...stores, holidays: holidaysIn(workspace.settings.holidays) };
}

/** Where a workspace's calendar is read into: what is taken in from it, its time off, its zone. */
interface CalendarPlace extends Pick<CalendarSources, 'taken' | 'timeOff'> {
  readonly zone: string;
}

/**
 * The workspace's calendar with what is taken in from it: the one an account connected, unless the environment sets
 * another; none without either, and in a copy that holds no workspace.
 */
function calendarOf(
  { isFirst, accounts, reporter }: Ground,
  { env, fixed, workspace }: RunWith,
  { taken, timeOff, zone }: CalendarPlace,
): CalendarSources | null {
  if (workspace === null) return null;
  const kept = fixed.calendar === undefined ? keptCalendar(workspace) : null;
  const calendar =
    kept === null ? timeOffCalendar(env, zone, calendarConsent(env, isFirst)) : connectedCalendar(kept, accounts, zone);
  return calendar === null ? null : { calendar, taken, timeOff, reporter };
}

/** The parts of this workspace (none: an empty copy), over the copy's environment and database. */
export async function partsFor(ground: Ground, workspace: Workspace | null): Promise<Parts> {
  const run = runWith(ground, workspace);
  const { env, team, fixed } = run;
  const zone = (await team.read()).timezone;
  const clock = new SystemClock(zone);
  const folder = ground.folders.tasksOf(workspace?.id ?? null);
  const [tasks, priorities] = taskSources(env, { workspace, folder }, zone);
  const scope = scopeFor(workspace?.id ?? null);
  const payments = new DbPayments(ground.db, scope);
  const known = new DbProjects(ground.db, scope);
  const decisions = new DbDecisions(ground.db, scope);
  const [timeOff, cards] = [new DbTimeOff(ground.db, scope), new DbCards(ground.db, scope)];
  const [taken, work] = [new DbTakenEvents(ground.db, scope), new DbWork(ground.db, scope)];
  const settings = workspace?.settings ?? {};
  const profiles = new ProfilesService({ store: new DbProfiles(ground.db, scope), team, settings });
  const plans = new PlanService({
    tasks,
    team,
    payments,
    clock,
    priorities,
    calendar: calendarOf(ground, run, { taken, timeOff, zone }),
    costs: new DbCosts(ground.db, scope),
    decisions,
    timeOff,
    cards,
    profiles,
    ...ownOf(workspace, { projects: known, work }),
    taskUrlBase: browseBase(accountOf(env)),
    tell: () => tellChanged({ db: ground.db, scope }),
  });
  const books = { payments, plans, clock };
  const money = new PaymentsService(books);
  const costs = new CostsService(new DbCosts(ground.db, scope), books);
  const projects = new ProjectsService({ store: known, plans, clock });
  const calendars = { accounts: () => (fixed.calendar === undefined ? ground.accounts() : null), taken };
  const notes = new DbNotes(ground.db, scope);
  const kept = { calendars, decisions, work, timeOff, cards, notes, profiles, team, fixed };
  return { plans, money, costs, projects, ...kept, tracker: trackerOf(env, tasks), zone, clock };
}
