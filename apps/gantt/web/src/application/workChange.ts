// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change of the workspace's statuses and types, from what GanttApp made of the lists to what the server is asked.
 */
import type { WorkAsked, WorkStatus, WorkType } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';

/** GanttApp's save of the statuses and types. */
type OnWorkSave = NonNullable<GanttAppProps['onWorkSave']>;

/** The lists whole, as GanttApp would have them after the change. */
export type WindowWork = Parameters<OnWorkSave>[0];

/** The change as GanttApp tells it: the list, the entry as its form was opened on it, and where a removed one's tasks go. */
export type WindowWorkChange = Parameters<OnWorkSave>[1];

/** An entry as GanttApp's form was opened on it. */
type Seen = NonNullable<WindowWorkChange['seen']>;

/** The entry to be kept, its name as the server spells it: an accented letter one way; undefined when the lists have none. */
function wantedIn<Entry extends { readonly id: string; readonly name: string | null }>(
  entries: readonly Entry[],
  id: string,
): Entry | undefined {
  const wanted = entries.find((entry) => entry.id === id);
  return wanted && { ...wanted, name: wanted.name?.normalize('NFC') ?? null };
}

/** The status a form was opened on; null when it was opened on none. */
function statusSeen(seen: Seen): WorkStatus | null {
  if ('level' in seen || 'kind' in seen) return null;
  return { id: seen.id, name: seen.name, means: seen.means };
}

/** The type a form was opened on; null when it was opened on none. */
function typeSeen(seen: Seen): WorkType | null {
  return 'level' in seen ? { id: seen.id, name: seen.name, level: seen.level, statuses: seen.statuses } : null;
}

/** A status added, or changed from what it was; null when it says neither what it was nor what it is to be. */
function statusAsked(work: WindowWork, { action, id, seen }: WindowWorkChange): WorkAsked | null {
  const [list, wanted] = ['statuses' as const, wantedIn(work.statuses, id)];
  const [was, entry] = [seen && statusSeen(seen), wanted && { name: wanted.name, means: wanted.means }];
  if (!entry) return null;
  if (action === 'work.add') return { action, list, entry };
  return was ? { action: 'work.edit', list, was, entry } : null;
}

/** A type added, or changed from what it was, never its level; null when it says neither what it was nor is to be. */
function typeAsked({ types }: WindowWork, change: WindowWorkChange): WorkAsked | null {
  const wanted = wantedIn(types, change.id);
  if (wanted === undefined) return null;
  const { name, level, statuses } = wanted;
  if (change.action === 'work.add') return { action: change.action, list: 'types', entry: { name, level, statuses } };
  const was = change.seen ? typeSeen(change.seen) : null;
  return was && { action: 'work.edit', list: 'types', was, entry: { name, statuses } };
}

/** The removal of the entry a form was opened on, and where its tasks go; null when it was opened on none. */
function removalAsked({ list, seen, to = null }: WindowWorkChange): WorkAsked | null {
  if (!seen) return null;
  const [status, type] = [statusSeen(seen), typeSeen(seen)];
  if (list === 'types') return type && { action: 'work.remove', list, was: type, to };
  return status && { action: 'work.remove', list: 'statuses', was: status, to };
}

/**
 * The change to ask the server for, made on the entry as the form was opened on it.
 *
 * @remarks
 * Null when there is nothing to ask: no such entry, or a list the server does not keep.
 */
export function workAsked(work: WindowWork, change: WindowWorkChange): WorkAsked | null {
  if (change.list === 'fields') return null;
  if (change.action === 'work.remove') return removalAsked(change);
  return change.list === 'types' ? typeAsked(work, change) : statusAsked(work, change);
}
