// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What follows the copy's workspace, built over its environment and the database: the tasks and priorities, the
 * time off calendar, the team, the plan and the money.
 *
 * @remarks
 * Made again by the composition root each time the workspace changes (`application/workspace.ts`), so a demo made
 * or a workspace deleted is served without a restart.
 */
import { existsSync } from 'node:fs';
import type { Kysely } from 'kysely';
import {
  accountOf,
  DEFAULT_PLACES,
  envFor,
  fixedBy,
  shapeFor,
  siteOf,
  teamFor,
  value,
  type Env,
} from './environment.ts';
import { CostsService, PaymentsService } from './application/money.ts';
import type { Priorities, TaskSource, TimeOffCalendar } from './application/ports.ts';
import { PlanService } from './application/refresh.ts';
import type { Parts } from './application/copyParts.ts';
import { originOf, type Workspace } from './domain/workspace.ts';
import { JiraCache } from './infrastructure/atlassian/cache.ts';
import { USUAL_SHAPE } from './infrastructure/atlassian/shape.ts';
import { DemoTracker } from './infrastructure/demo/tracker.ts';
import { TRACKER_NAME, trackerSources } from './infrastructure/atlassian/sources.ts';
import { GoogleCalendar } from './infrastructure/calendar/google.ts';
import { IcsCalendar } from './infrastructure/calendar/ics.ts';
import { GoogleToken } from './infrastructure/calendar/token.ts';
import { DbCosts } from './infrastructure/database/costs.ts';
import { DbPayments } from './infrastructure/database/payments.ts';
import { scopeFor } from './infrastructure/database/queries.ts';
import type { Database } from './infrastructure/database/schema.ts';
import type { DbWorkspaces } from './infrastructure/database/workspaces.ts';
import { SystemClock } from './infrastructure/files.ts';

/** The folder of the workspace's task copy: `CACHE_DIR`/jira. */
export function tasksFolder(env: Env): string {
  return `${value(env, 'CACHE_DIR', DEFAULT_PLACES.data)}/jira`;
}

/** Jira mirrored into the cache, and the priorities page, when the account is set; else the cache alone. */
export function atlassian(env: Env, zone: string, shape = USUAL_SHAPE): readonly [TaskSource, Priorities | null] {
  const cache = new JiraCache(tasksFolder(env));
  const page = value(env, 'PRIORITIES_PAGE_ID');
  return trackerSources(accountOf(env), { cache, page, shape }, zone);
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

/** Where a task opens in the tracker: the site's `/browse/` address, or none without a site. */
export function browseBase(site: string): string {
  return site === '' ? '' : `${site}/browse/`;
}

/**
 * Where the workspace's tasks and priorities come from: a demo's invented tracker, laid out for the day it is read on;
 * else Jira over the environment's account, or its task copy alone.
 */
function taskSources(env: Env, workspace: Workspace | null, zone: string): readonly [TaskSource, Priorities | null] {
  const clock = new SystemClock(zone);
  if (workspace === null || originOf(workspace.settings) !== 'demo') return atlassian(env, zone, shapeFor(workspace));
  const tracker = new DemoTracker(clock);
  return [tracker, tracker];
}

/** The name of the tracker the tasks are pulled from: Jira's when its account is set or the demo stands in for it; null for none. */
export function trackerOf(env: Env, tasks: TaskSource): string | null {
  return accountOf(env) !== null || tasks instanceof DemoTracker ? TRACKER_NAME : null;
}

/** The copy's environment, its database and its workspaces' store: what every workspace's parts are built over. */
interface Ground {
  readonly env: Env;
  readonly db: Kysely<Database>;
  readonly store: DbWorkspaces;
}

/** The parts of this workspace (none: an empty copy), over the copy's environment and database. */
export async function partsFor({ env: given, db, store }: Ground, workspace: Workspace | null): Promise<Parts> {
  const env = envFor(given, workspace);
  const team = teamFor(env, { store, workspace }, db);
  const zone = (await team.read()).timezone;
  const clock = new SystemClock(zone);
  const [tasks, priorities] = taskSources(env, workspace, zone);
  const site = siteOf(env);
  const scope = scopeFor(workspace?.id ?? null);
  const payments = new DbPayments(db, scope);
  const plans = new PlanService({
    tasks,
    team,
    payments,
    clock,
    priorities,
    calendar: timeOffCalendar(env, zone),
    costs: new DbCosts(db, scope),
    taskUrlBase: browseBase(site),
  });
  const books = { payments, plans, clock };
  const money = new PaymentsService(books);
  const costs = new CostsService(new DbCosts(db, scope), books);
  return { plans, money, costs, team, tracker: trackerOf(env, tasks), zone, clock, fixed: fixedBy(given, workspace) };
}
