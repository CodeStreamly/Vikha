// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change of the workspace's statuses, types and priorities, from what GanttApp made of the lists to what the server
 * is asked.
 */
import type { PriorityAsked, TaskAnswer, WorkAsked, WorkStatus, WorkType } from '@vikha/domain';
import { ComingLaterError } from './comingLater.ts';
import { priorityAsked } from './priorityChange.ts';
import {
  entrySeen,
  NO_SETS,
  shownIn,
  toAlone,
  wantedIn,
  type WindowEntry,
  type WindowWork,
  type WindowWorkChange,
} from './windowWork.ts';

/** What a change of a list the server does not keep is refused with. */
const NOT_KEPT = {
  fields: 'Vikha does not keep fields of a workspace’s own yet',
  sets: NO_SETS,
} as const;

/** The status an entry is; null when it is another. */
function statusIn(entry: WindowEntry): WorkStatus | null {
  if (!('means' in entry)) return null;
  return { id: entry.id, name: entry.name, means: entry.means };
}

/** The type an entry is; null when it is another. */
function typeIn(entry: WindowEntry): WorkType | null {
  return 'level' in entry ? { id: entry.id, name: entry.name, level: entry.level, statuses: entry.statuses } : null;
}

/** What one task gets in place of a type: the type, and its status where the person chose one. */
function withState({ to, state }: TaskAnswer): TaskAnswer {
  return state === undefined ? { to } : { to, state };
}

/** A status added, or changed from what it was; null when it says neither what it was nor what it is to be. */
function statusAsked(work: WindowWork, change: WindowWorkChange): WorkAsked | null {
  const wanted = wantedIn(work.statuses, change.id);
  if (wanted === undefined) return null;
  const entry = { name: wanted.name, means: wanted.means };
  if (change.action === 'work.add') return { action: change.action, list: 'statuses', entry };
  const seen = entrySeen(change);
  const was = seen && statusIn(seen);
  return was && { action: 'work.edit', list: 'statuses', was, entry };
}

/** A type added, or changed from what it was, never its level; null when it says neither what it was nor is to be. */
function typeAsked({ types }: WindowWork, change: WindowWorkChange): WorkAsked | null {
  const wanted = wantedIn(types, change.id);
  if (wanted === undefined) return null;
  const { name, level, statuses } = wanted;
  if (change.action === 'work.add') return { action: change.action, list: 'types', entry: { name, level, statuses } };
  const seen = entrySeen(change);
  const was = seen && typeIn(seen);
  return was && { action: 'work.edit', list: 'types', was, entry: { name, statuses } };
}

/** The removal of the entry a form was opened on, and what its tasks get; null when it was opened on none. */
function removalAsked(change: WindowWorkChange): WorkAsked | null {
  const [entry, to] = [change.was ?? null, change.to ?? null];
  if (entry === null) return null;
  if (change.list === 'types') {
    const type = typeIn(entry);
    return type && { action: 'work.remove', list: 'types', was: type, to, ...shownIn(change, withState) };
  }
  const status = statusIn(entry);
  return status && { action: 'work.remove', list: 'statuses', was: status, to, ...shownIn(change, toAlone) };
}

/**
 * The change to ask the server for, made on the entry as the form was opened on it.
 *
 * @remarks
 * Null when there is nothing to ask: no such entry, or a change that does not say what was there. `first` is the
 * priority the page was told a new task gets, null for none.
 *
 * @throws ComingLaterError for a list the server does not keep.
 */
export function workAsked(
  work: WindowWork,
  change: WindowWorkChange,
  first: string | null,
): WorkAsked | PriorityAsked | null {
  const { list, action } = change;
  if (list === 'fields' || list === 'sets') throw new ComingLaterError(NOT_KEPT[list]);
  if (list === 'priorities') return priorityAsked(work, change, first);
  if (action === 'work.remove') return removalAsked(change);
  return list === 'types' ? typeAsked(work, change) : statusAsked(work, change);
}
