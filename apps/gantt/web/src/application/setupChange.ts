// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save from the workspace's settings window as the server takes it: the parts it keeps, in its own words, and the
 * settings the copy would run on after it.
 *
 * @remarks
 * The server keeps the name, the icon, the address, the tracker (its site, account, project, token, priorities page, fields and statuses),
 * the calendar, the team's connected one (`setupCalendar.ts`), the time zone, the public holidays, the AI, the automations and where problems go (`setupProblems.ts`). A part the window shows in a shape the server has no word
 * for (a status in the backlog's or the waiting column, a due or estimate field, all of the tracker's projects or
 * several, the AI turned on) is left as the
 * server holds it, so the window's setup after the save differs there and the save names it as not kept
 * (`setupParts.ts`).
 */
import type { TaskStatus, WorkspaceAi, WorkspaceChange, WorkspaceHolidays, WorkspaceView } from '@vikha/domain';
import type { GanttTask, PublicHoliday, WorkspaceSetup } from '../../../design-system/index.d.ts';
import { canonical } from '../domain/canonical.ts';
import { calendarAfter, calendarAsked } from './setupCalendar.ts';
import { problemsAsked } from './setupProblems.ts';

/** The board's column each of the chart's statuses is shown in. */
const COLUMNS: Readonly<Record<TaskStatus, GanttTask['status']>> = {
  'To Do': 'todo',
  'In Progress': 'progress',
  'In Review': 'progress',
  Blocked: 'blocked',
  Done: 'done',
  Canceled: 'canceled',
};

/** The chart's status a column stands for, where it has one. */
const STATUS_OF: ReadonlyMap<string, TaskStatus> = new Map([
  ['todo', 'To Do'],
  ['progress', 'In Progress'],
  ['blocked', 'Blocked'],
  ['done', 'Done'],
  ['canceled', 'Canceled'],
]);

/** The tracker's statuses as the board's columns; none when the tracker's usual ones are read. */
export function columnsOf(statuses: WorkspaceView['tracker']['statuses']): WorkspaceSetup['statuses'] {
  return Object.fromEntries(Object.entries(statuses ?? {}).map(([name, status]) => [name, COLUMNS[status]]));
}

/** The statuses as set: the held one where its column stays, else the column's own; those with none left out. */
function statusesOf(set: WorkspaceSetup['statuses'], held: WorkspaceView['tracker']['statuses']): TrackerStatuses {
  if (canonical(set) === canonical(columnsOf(held))) return held;
  return Object.fromEntries(
    Object.entries(set).flatMap(([name, column]) => {
      const kept = held?.[name];
      const status = kept !== undefined && COLUMNS[kept] === column ? kept : STATUS_OF.get(column);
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

/** The tracker's projects as the settings list them: the one the copy reads, or none. */
export function projectsOf(project: string): string[] {
  return project === '' ? [] : [project];
}

/** The tracker's project as set: the one chosen or none; as held when all or several are, which the copy cannot read. */
function projectOf({ projects = [] }: WorkspaceSetup['jira'], held: string): string {
  return projects === 'all' || projects.length > 1 ? held : (projects[0] ?? '');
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

/**
 * The change a saved setup asks of the server, over the settings it was opened with; `letIn` is the account let in to
 * its calendars since then, null when none was.
 */
export function changeOf(next: WorkspaceSetup, view: WorkspaceView, letIn: string | null = null): WorkspaceChange {
  const { jira } = next;
  return {
    name: next.name,
    logo: next.logo ?? null,
    address: next.address === undefined || next.address === view.address ? null : next.address,
    tracker: {
      site: jira.site,
      email: jira.email,
      project: projectOf(jira, view.tracker.project),
      prioritiesPage: next.priorities,
      fields: fieldsOf(next.fields, view.tracker.fields),
      statuses: statusesOf(next.statuses, view.tracker.statuses),
    },
    token: jira.token === undefined || jira.token === '' ? null : jira.token,
    calendar: next.calendar,
    teamCalendar: calendarAsked(next.teamCalendar, view.teamCalendar, letIn),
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
    calendar: change.calendar,
    teamCalendar: calendarAfter(view.teamCalendar, change.teamCalendar),
    timezone: change.timezone,
    holidays: change.holidays,
    ai: change.ai,
    automations: change.automations,
    problems: change.problems,
  };
}
