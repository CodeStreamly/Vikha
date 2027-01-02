// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save from the workspace's settings window as the server takes it: the parts it keeps, in its own words, and the
 * settings the copy would run on after it.
 *
 * @remarks
 * The server keeps the name, the icon, the address, the tracker (its site, account, project, token, priorities page, fields and statuses),
 * the time zone, the public holidays, the AI, the automations and where problems go (`setupProblems.ts`). A part the
 * window shows in a shape the server has no word for (a status in the backlog's or the waiting column, a due or
 * estimate field, the AI turned on) is left as the server holds it, so the window's setup after the save differs there
 * and the save names it as not kept (`setupParts.ts`). The calendars time off is read from are no part of the window:
 * every save leaves them as they are.
 */
import {
  canonical,
  STATUS_MEANS,
  TASK_STATUSES,
  type TrackerProjects,
  type WorkspaceAi,
  type WorkspaceChange,
  type WorkspaceHolidays,
  type WorkspaceView,
} from '@vikha/domain';
import type { PublicHoliday, WorkspaceSetup } from '../../../design-system/index.d.ts';
import { problemsAsked } from './setupProblems.ts';

/**
 * The tracker's statuses as the board's columns, each status of the chart in the one of its meaning; none when the
 * tracker's usual ones are read.
 */
export function columnsOf(statuses: WorkspaceView['tracker']['statuses']): WorkspaceSetup['statuses'] {
  return Object.fromEntries(Object.entries(statuses ?? {}).map(([name, status]) => [name, STATUS_MEANS[status]]));
}

/** The statuses as set, each as its column means; those of a column with no status left out, and as held when nothing is set anew. */
function statusesOf(set: WorkspaceSetup['statuses'], held: WorkspaceView['tracker']['statuses']): TrackerStatuses {
  if (canonical(set) === canonical(columnsOf(held))) return held;
  return Object.fromEntries(
    Object.entries(set).flatMap(([name, column]) => {
      const status = TASK_STATUSES.find((one) => STATUS_MEANS[one] === column);
      return status === undefined ? [] : [[name, status] as const];
    }),
  );
}

/** The tracker's statuses as the server keeps them. */
type TrackerStatuses = WorkspaceView['tracker']['statuses'];

/** The fields as set: both the server reads, when both are chosen; else as held. */
function fieldsOf(set: WorkspaceSetup['fields'], held: WorkspaceView['tracker']['fields']): TrackerFields {
  const { project, start } = set;
  return typeof project === 'string' && typeof start === 'string' ? { project, start } : held;
}

/** The tracker's projects as picked; none when the setup says nothing of them. */
function projectsPicked({ projects = [] }: WorkspaceSetup['jira']): TrackerProjects {
  return projects;
}

/** The tracker's fields as the server keeps them. */
type TrackerFields = WorkspaceView['tracker']['fields'];

/**
 * The AI as the server keeps it: its settings, without the account a key check found or a key typed.
 *
 * @remarks
 * It stays off where it is off: turning it on takes the workspace's own key, which Vikha does not keep yet.
 */
function aiOf(ai: WorkspaceSetup['ai'], held: WorkspaceView['ai']): WorkspaceAi | null {
  if (ai === undefined) return null;
  const { provider, model, effort, guide, sessions } = ai;
  const given = { model, effort, guide, meetings: ai.meetings, sessions };
  return {
    on: ai.on && held?.on === true,
    provider,
    ...Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)),
  };
}

/** The name of a day off in words; one the design names in several languages, in English. */
function nameOf({ name }: PublicHoliday): string {
  return typeof name === 'string' ? name : name.en;
}

/** The public holidays as set; the days worked on and added as held when the setup says nothing of them. */
function holidaysOf({ holidays, daysOff }: WorkspaceSetup, held: WorkspaceHolidays): WorkspaceHolidays {
  const { off, own } = daysOff ?? held;
  return { country: holidays, off: [...off], own: own.map((day) => ({ date: day.date, name: nameOf(day) })) };
}

/** The change a saved setup asks of the server, over the settings it was opened with. */
export function changeOf(next: WorkspaceSetup, view: WorkspaceView): WorkspaceChange {
  const { jira } = next;
  return {
    name: next.name,
    logo: next.logo ?? null,
    address: next.address === undefined || next.address === view.address ? null : next.address,
    tracker: {
      site: jira.site,
      email: jira.email,
      projects: projectsPicked(jira),
      prioritiesPage: next.priorities,
      fields: fieldsOf(next.fields, view.tracker.fields),
      statuses: statusesOf(next.statuses, view.tracker.statuses),
    },
    token: jira.token === undefined || jira.token === '' ? null : jira.token,
    calendar: view.calendar,
    teamCalendar: null,
    timezone: next.tz,
    holidays: holidaysOf(next, view.holidays),
    ai: aiOf(next.ai, view.ai),
    automations: next.automations ?? [],
    problems: problemsAsked(next.problems),
  };
}

/** The settings the copy would run on once the server keeps the change. */
export function viewAfter(view: WorkspaceView, change: WorkspaceChange): WorkspaceView {
  const { tracker } = view;
  return {
    ...view,
    name: change.name,
    logo: change.logo,
    address: change.address ?? view.address,
    tracker: { ...tracker, ...change.tracker, tokenSet: tracker.tokenSet || change.token !== null },
    timezone: change.timezone,
    holidays: change.holidays,
    ai: change.ai,
    automations: change.automations,
    problems: change.problems,
  };
}
