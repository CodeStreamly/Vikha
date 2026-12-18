// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's workspace settings (`GET /api/workspace`, `apps/gantt/server/src/interface/workspace.ts`) as the
 * page's WorkspaceViews.
 *
 * @remarks
 * The answer is `{"workspace": {...}}`, null in an empty copy; a 403 (the person may not see the settings) reads as
 * none too, so the page shows no entry. An answer holding a workspace the page cannot read is refused whole.
 */
import type { TaskStatus, WorkspacePerson, WorkspaceTracker, WorkspaceView } from '@vikha/domain';
import type { WorkspaceViews } from '../application/ports.ts';
import { answered, fieldOf, readRequest } from './serverAnswer.ts';
import type { Fetch } from './serverAnswer.ts';

/** The answer of one who may not see the settings. */
const NOT_YOURS = 403;

/** The chart's statuses a tracker's status may be read as. */
const STATUSES: readonly TaskStatus[] = ['To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled'];

/** The text a value holds under the key, or null when it is missing or not a text. */
function textOf(value: unknown, key: string): string | null {
  const text = fieldOf(value, key);
  return typeof text === 'string' ? text : null;
}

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
  const [project, prioritiesPage] = [textOf(value, 'project'), textOf(value, 'prioritiesPage')];
  const [tokenSet, fields] = [fieldOf(value, 'tokenSet'), fieldsOf(fieldOf(value, 'fields'))];
  const statuses = statusesOf(fieldOf(value, 'statuses'));
  if (site === null || email === null || project === null || prioritiesPage === null) return null;
  if (typeof tokenSet !== 'boolean' || fields === undefined || statuses === undefined) return null;
  return { site, email, project, prioritiesPage, tokenSet, fields, statuses };
}

/** A person of the team a value holds, when they have an id, a name and an email. */
function personOf(value: unknown): WorkspacePerson | null {
  const [id, name, email] = [textOf(value, 'id'), textOf(value, 'name'), textOf(value, 'email')];
  return id === null || name === null || email === null ? null : { id, name, email };
}

/** The team a value lists, when every person in it is one. */
function teamOf(value: unknown): WorkspacePerson[] | null {
  if (!Array.isArray(value)) return null;
  const listed: readonly unknown[] = value;
  const team = listed.flatMap((person) => personOf(person) ?? []);
  return team.length === listed.length ? team : null;
}

/** The workspace a value holds, null for none; undefined when it is not one. */
function viewOf(value: unknown): WorkspaceView | null | undefined {
  if (value === null) return null;
  const [name, calendar, timezone] = [textOf(value, 'name'), textOf(value, 'calendar'), textOf(value, 'timezone')];
  const [tracker, team] = [trackerOf(fieldOf(value, 'tracker')), teamOf(fieldOf(value, 'team'))];
  if (name === null || calendar === null || timezone === null || tracker === null || team === null) return undefined;
  return { name, tracker, calendar, timezone, team };
}

/** The server's answer: the workspace, or its reason for refusing. */
interface WorkspaceAnswer {
  error?: string;
  workspace?: unknown;
}

/** GET reads the workspace's settings. */
export function httpWorkspaceView(fetchFn: Fetch<'GET'>): WorkspaceViews {
  return {
    read: async () => {
      const reply = await fetchFn('/api/workspace', readRequest('GET'));
      if (reply.status === NOT_YOURS) return null;
      let view: WorkspaceView | null | undefined;
      const isReadable = (answer: WorkspaceAnswer): answer is WorkspaceAnswer => {
        view = viewOf(answer.workspace);
        return view !== undefined;
      };
      await answered(reply, isReadable);
      return view ?? null;
    },
  };
}
