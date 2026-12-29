// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's workspace settings (`GET` and `PUT /api/workspace`, `DELETE /api/workspace/example`, and
 * `POST /api/workspace/tracker`; `apps/gantt/server/src/interface/workspace.ts`, `trackerCheck.ts`) as the page's WorkspaceViews.
 *
 * @remarks
 * The answer is `{"workspace": {...}}`, null in an empty copy; to a read, a 403 (the person may not see the settings)
 * reads as none too, so the page shows no entry. A save the server refuses (400, 401, 403, 422 with `{error}`) is a
 * {@link RequestRefusedError} with its reason, one that gives an address not available (409) an
 * {@link AddressTakenError}. An answer holding a workspace the page cannot read is refused whole.
 */
import type {
  TaskStatus,
  TrackerSeen,
  WorkspaceChange,
  WorkspacePerson,
  WorkspaceTracker,
  WorkspaceView,
} from '@vikha/domain';
import { RequestRefusedError, type WorkspaceViews } from '../application/ports.ts';
import { AddressTakenError } from '../application/workspaces.ts';
import { teamCalendarOf } from './calendarAnswer.ts';
import {
  answered,
  everyOf,
  fieldOf,
  isTextOrNull,
  jsonRequest,
  projectsOf,
  readRequest,
  textOf,
} from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';
import { isSeen } from './trackerAnswer.ts';
import { aiOf, automationsOf, fixedOf, holidaysOf, problemsOf } from './workspaceAnswer.ts';

/** The answer of one who may not see the settings. */
const NOT_YOURS = 403;

/** The chart's statuses a tracker's status may be read as. */
const STATUSES: readonly TaskStatus[] = ['To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled'];

/** The statuses a value maps, null for none; undefined when it is not a map to the chart's statuses. */
function statusesOf(value: unknown): WorkspaceTracker['statuses'] | undefined {
  if (value === null) return null;
  if (typeof value !== 'object') return undefined;
  const mapped = Object.entries(value).flatMap(([name, status]: [string, unknown]) => {
    const known = STATUSES.find((one) => one === status);
    return known === undefined ? [] : [[name, known] as const];
  });
  return mapped.length === Object.keys(value).length ? Object.fromEntries(mapped) : undefined;
}

/** The fields a value names, null for none; undefined when it is not both of them. */
function fieldsOf(value: unknown): WorkspaceTracker['fields'] | undefined {
  if (value === null) return null;
  const [project, start] = [textOf(value, 'project'), textOf(value, 'start')];
  return project === null || start === null ? undefined : { project, start };
}

/** The tracker a value holds, when every field is there with its type. */
function trackerOf(value: unknown): WorkspaceTracker | null {
  const [site, email] = [textOf(value, 'site'), textOf(value, 'email')];
  const [projects, prioritiesPage] = [projectsOf(fieldOf(value, 'projects')), textOf(value, 'prioritiesPage')];
  const [tokenSet, fields] = [fieldOf(value, 'tokenSet'), fieldsOf(fieldOf(value, 'fields'))];
  const statuses = statusesOf(fieldOf(value, 'statuses'));
  if (site === null || email === null || projects === null || prioritiesPage === null) return null;
  if (typeof tokenSet !== 'boolean' || fields === undefined || statuses === undefined) return null;
  return { site, email, projects, prioritiesPage, tokenSet, fields, statuses };
}

/** A person of the team a value holds, when they have an id, a name and an email. */
function personOf(value: unknown): WorkspacePerson | null {
  const [id, name, email] = [textOf(value, 'id'), textOf(value, 'name'), textOf(value, 'email')];
  return id === null || name === null || email === null ? null : { id, name, email };
}

/** The team a value lists, when every person in it is one. */
function teamOf(value: unknown): WorkspacePerson[] | null {
  return everyOf(value, personOf);
}

/** What a value holds besides the tracker and the team. */
type Extras = Omit<WorkspaceView, 'name' | 'tracker' | 'calendar' | 'timezone' | 'team'>;

/** The icon, the address and the public holidays, as a value holds them; undefined when it does not. */
function ownOf(value: unknown): Pick<Extras, 'logo' | 'address' | 'holidays'> | undefined {
  const [logo, address] = [fieldOf(value, 'logo'), textOf(value, 'address')];
  const holidays = holidaysOf(fieldOf(value, 'holidays'));
  return !isTextOrNull(logo) || address === null || holidays === null ? undefined : { logo, address, holidays };
}

/** The team's connected calendar and whether one can be connected here, as a value holds them; undefined when it does not. */
function calendarsOf(value: unknown): Pick<Extras, 'teamCalendar' | 'connectsCalendar'> | undefined {
  const [teamCalendar, connects] = [teamCalendarOf(fieldOf(value, 'teamCalendar')), fieldOf(value, 'connectsCalendar')];
  return teamCalendar === undefined || typeof connects !== 'boolean'
    ? undefined
    : { teamCalendar, connectsCalendar: connects };
}

/**
 * What is the workspace's own, its connected calendar, the AI, the automations, where problems go, what the environment sets and whether the
 * example is there, as a value holds them; undefined when it does not.
 */
function extrasOf(value: unknown): Extras | undefined {
  const [ai, automations] = [aiOf(fieldOf(value, 'ai')), automationsOf(fieldOf(value, 'automations'))];
  const [problems, fixed] = [problemsOf(fieldOf(value, 'problems')), fixedOf(fieldOf(value, 'fixed'))];
  const [own, calendars, example] = [ownOf(value), calendarsOf(value), fieldOf(value, 'example')];
  if (own === undefined || calendars === undefined) return undefined;
  if (ai === undefined || automations === null || fixed === null) return undefined;
  return problems === null || typeof example !== 'boolean'
    ? undefined
    : { ...own, ...calendars, ai, automations, problems, fixed, example };
}

/** The workspace a value holds, null for none; undefined when it is not one. */
function viewOf(value: unknown): WorkspaceView | null | undefined {
  if (value === null) return null;
  const [name, calendar, timezone] = [textOf(value, 'name'), textOf(value, 'calendar'), textOf(value, 'timezone')];
  const [tracker, team, extras] = [
    trackerOf(fieldOf(value, 'tracker')),
    teamOf(fieldOf(value, 'team')),
    extrasOf(value),
  ];
  if (name === null || calendar === null || timezone === null || tracker === null) return undefined;
  return team === null || extras === undefined ? undefined : { name, tracker, calendar, timezone, team, ...extras };
}

/** The server's answer: the workspace, or its reason for refusing. */
interface WorkspaceAnswer {
  error?: string;
  workspace?: unknown;
}

/** The statuses the server refuses a save with, saying why. */
const REFUSED = new Set([400, 401, 403, 422]);

/** The workspace a reply holds, null for none; rejects when the reply fails or holds none the page can read. */
async function viewIn(reply: Reply): Promise<WorkspaceView | null> {
  let view: WorkspaceView | null | undefined;
  const isReadable = (answer: WorkspaceAnswer): answer is WorkspaceAnswer => {
    view = viewOf(answer.workspace);
    return view !== undefined;
  };
  await answered(reply, isReadable);
  return view ?? null;
}

/** The status of a save that gives an address that is not available. */
const TAKEN = 409;

/** A save's failure as the page takes it: with the server's reason when it refused, else as it is. */
function refusalOf(status: number, failure: unknown): unknown {
  if (!(failure instanceof Error)) return failure;
  if (status === TAKEN) return new AddressTakenError(failure.message);
  return REFUSED.has(status) ? new RequestRefusedError(failure.message) : failure;
}

/** The workspace a save's reply holds; a refusal with its reason when the server refused it. */
async function savedIn(reply: Reply): Promise<WorkspaceView> {
  const view = await viewIn(reply).catch((failure: unknown) => {
    throw refusalOf(reply.status, failure);
  });
  if (view === null) throw new Error('The server kept no workspace');
  return view;
}

/** What the tracker told in a check's reply; a refusal with its reason when the server refused it. */
async function seenIn(reply: Reply): Promise<TrackerSeen> {
  const { who, projects } = await answered(reply, isSeen).catch((failure: unknown) => {
    throw refusalOf(reply.status, failure);
  });
  return { who, projects };
}

/**
 * GET reads the workspace's settings, PUT keeps a change to them, DELETE takes the example out of the workspace, POST
 * checks the tracker's connection.
 */
export function httpWorkspaceView(fetchFn: Fetch<'GET' | 'PUT' | 'DELETE' | 'POST'>): WorkspaceViews {
  return {
    read: async () => {
      const reply = await fetchFn('/api/workspace', readRequest('GET'));
      return reply.status === NOT_YOURS ? null : viewIn(reply);
    },
    save: async (workspace: WorkspaceChange, why) =>
      savedIn(await fetchFn('/api/workspace', jsonRequest('PUT', { workspace, why }))),
    seenBy: async (asked) => seenIn(await fetchFn('/api/workspace/tracker', jsonRequest('POST', asked))),
    clearExample: async () => savedIn(await fetchFn('/api/workspace/example', readRequest('DELETE'))),
  };
}
