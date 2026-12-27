// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types at the local server (`POST /api/workspace/work`, `apps/gantt/server/src/interface/work.ts`) as
 * the page's WorkStore.
 */
import { WORK_LEVELS, WORK_MEANINGS, type WorkLists, type WorkStatus, type WorkType } from '@vikha/domain';
import { WorkRefusedError, type WorkStore } from '../application/work.ts';
import {
  bodyOf,
  everyOf,
  failureOf,
  fieldOf,
  isTextOrNull,
  jsonRequest,
  oneOf,
  textOf,
  type Fetch,
} from './serverAnswer.ts';

/** The id and the name every entry has; null when the value lacks one. */
function listedOf(value: unknown): Pick<WorkStatus, 'id' | 'name'> | null {
  const [id, name] = [textOf(value, 'id'), fieldOf(value, 'name')];
  return id !== null && isTextOrNull(name) ? { id, name } : null;
}

/** The status a value is; null when it is none. */
function statusOf(value: unknown): WorkStatus | null {
  const [listed, means] = [listedOf(value), oneOf(WORK_MEANINGS, fieldOf(value, 'means'))];
  return listed && means && { ...listed, means };
}

/** The type a value is, null for every status; null when it is none. */
function typeOf(value: unknown): WorkType | null {
  const [listed, level] = [listedOf(value), oneOf(WORK_LEVELS, fieldOf(value, 'level'))];
  const through = fieldOf(value, 'statuses');
  const statuses = everyOf(through, (id) => (typeof id === 'string' ? id : null));
  if (statuses === null && through !== null) return null;
  return listed && level && { ...listed, level, statuses };
}

/** The lists a body holds; null when it does not hold both whole. */
function listsIn(body: unknown): WorkLists | null {
  const work = fieldOf(body, 'work');
  const [statuses, types] = [everyOf(fieldOf(work, 'statuses'), statusOf), everyOf(fieldOf(work, 'types'), typeOf)];
  return statuses && types && { statuses, types };
}

/**
 * What a removal that leaves tasks without a status or a type is refused with; null for any other refusal.
 *
 * @remarks
 * The settings ask where the tasks go only when the plan on the page has some, so this comes when the tasks are newer.
 */
function tasksLeft(body: unknown): string | null {
  const tasks = fieldOf(body, 'tasks');
  if (textOf(body, 'kind') !== 'tasks' || typeof tasks !== 'number') return null;
  return tasks === 1
    ? '1 task has it now, choose where it goes'
    : `${String(tasks)} tasks have it now, choose where they go`;
}

/** Why the change was not made: refused at a field when the body names one, else as every other answer says it. */
function refusalOf(status: number, body: unknown): Error {
  const field = textOf(body, 'field');
  const failure = failureOf(status, body);
  if (field === null) return failure;
  const why = { kind: textOf(body, 'kind'), type: textOf(body, 'type') };
  return new WorkRefusedError(field, tasksLeft(body) ?? failure.message, why);
}

/** The statuses and types over HTTP: each change posted with why, the lists after it answered. */
export function httpWork(fetchFn: Fetch<'POST'>): WorkStore {
  return {
    change: async (change, comment) => {
      const reply = await fetchFn('/api/workspace/work', jsonRequest('POST', { change, comment }));
      const body = await bodyOf(reply);
      const lists = reply.ok ? listsIn(body) : null;
      if (lists === null) throw refusalOf(reply.status, body);
      return lists;
    },
  };
}
