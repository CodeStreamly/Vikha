// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save from the workspace's settings window as the server takes it: the parts it keeps, in its own words, and the
 * settings the copy would run on after it.
 *
 * @remarks
 * The server keeps the name, the tracker (its site, account, project, token, priorities page, fields and statuses),
 * the calendar, the time zone, the AI, the automations and where problems go (`setupProblems.ts`). A part the window shows in a shape the server has no word
 * for (a status in the backlog's or the waiting column, a due or estimate field, the AI turned on) is left as the
 * server holds it, so the window's setup after the save differs there and the save names it as not kept
 * (`setupParts.ts`).
 */
import type { TaskStatus, WorkspaceAi, WorkspaceChange, WorkspaceView } from '@vikha/domain';
import type { GanttTask, WorkspaceSetup } from '../../../design-system/index.d.ts';
import { canonical } from '../domain/canonical.ts';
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
const STATUS_OF: Readonly<Partial<Record<GanttTask['status'], TaskStatus>>> = {
  todo: 'To Do',
  progress: 'In Progress',
  blocked: 'Blocked',
  done: 'Done',
  canceled: 'Canceled',
};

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
      const status = kept !== undefined && COLUMNS[kept] === column ? kept : STATUS_OF[column];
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

/** The change a saved setup asks of the server, over the settings it was opened with. */
export function changeOf(next: WorkspaceSetup, view: WorkspaceView): WorkspaceChange {
  const { jira } = next;
  return {
    name: next.name,
    tracker: {
      site: jira.site,
      email: jira.email,
      project: jira.project ?? '',
      prioritiesPage: next.priorities,
      fields: fieldsOf(next.fields, view.tracker.fields),
      statuses: statusesOf(next.statuses, view.tracker.statuses),
    },
    token: jira.token === undefined || jira.token === '' ? null : jira.token,
    calendar: next.calendar,
    timezone: next.tz,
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
    tracker: { ...tracker, ...change.tracker, tokenSet: tracker.tokenSet || change.token !== null },
    calendar: change.calendar,
    timezone: change.timezone,
    ai: change.ai,
    automations: change.automations,
    problems: change.problems,
  };
}
