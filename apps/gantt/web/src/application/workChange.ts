// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change of the workspace's statuses and types, between the page and the server: what GanttApp made of the lists
 * turned into the change asked, and what the server kept put into the lists as they were shown.
 */
import { workWith, workWithout, type WorkAsked, type WorkEntry, type WorkLists, type WorkType } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';

/** GanttApp's save of the statuses and types. */
type OnWorkSave = NonNullable<GanttAppProps['onWorkSave']>;

/** The lists whole, as GanttApp would have them after the change. */
export type WindowWork = Parameters<OnWorkSave>[0];

/** The change as GanttApp tells it: the list, the entry's id, and where a removed one's tasks go. */
export type WindowWorkChange = Parameters<OnWorkSave>[1];

/** What GanttApp saves, with the server's id for each id it goes by. */
interface Wanted {
  readonly work: WindowWork;
  readonly change: WindowWorkChange;
  readonly idOf: (id: string) => string;
}

/** The entry of this id; null when the list has none. */
function under<Entry extends { readonly id: string }>(list: readonly Entry[], id: string): Entry | null {
  return list.find((entry) => entry.id === id) ?? null;
}

/** A name as the server keeps it: an accented letter spelt one way. */
function spelt(name: string | null): string | null {
  return name?.normalize('NFC') ?? null;
}

/** The lists with every entry, and every status a type goes through, under the id this gives for its own. */
export function workUnder({ statuses, types }: WorkLists, idOf: Wanted['idOf']): WorkLists {
  return {
    statuses: statuses.map((status) => ({ ...status, id: idOf(status.id) })),
    types: types.map((type) => ({ ...type, id: idOf(type.id), statuses: type.statuses?.map(idOf) ?? null })),
  };
}

/** The change of a status; null when it is of one the server never showed. */
function statusAsked(shown: WorkLists, { work, change, idOf }: Wanted): WorkAsked | null {
  const [list, id] = ['statuses' as const, idOf(change.id)];
  const [was, wanted] = [under(shown.statuses, id), under(work.statuses, change.id)];
  const entry = wanted && { name: spelt(wanted.name), means: wanted.means };
  if (change.action === 'work.add') return entry && { action: change.action, list, entry };
  if (change.action === 'work.edit') return was && entry && { action: change.action, list, was, entry };
  return was && { action: change.action, list, was, to: goingTo(change, idOf) };
}

/** What a type is to be, the statuses it goes through by the server's ids; null for none. */
function typeWanted(type: WindowWork['types'][0] | null, idOf: Wanted['idOf']): Omit<WorkType, 'id'> | null {
  return type && { name: spelt(type.name), level: type.level, statuses: type.statuses?.map(idOf) ?? null };
}

/** The change of a type, never of its level; null when it is of one the server never showed. */
function typeAsked(shown: WorkLists, { work, change, idOf }: Wanted): WorkAsked | null {
  const list = 'types' as const;
  const [was, entry] = [under(shown.types, idOf(change.id)), typeWanted(under(work.types, change.id), idOf)];
  if (change.action === 'work.add') return entry && { action: change.action, list, entry };
  if (change.action === 'work.remove') return was && { action: change.action, list, was, to: goingTo(change, idOf) };
  return was && entry && { action: change.action, list, was, entry: { name: entry.name, statuses: entry.statuses } };
}

/** Where the tasks of a removed entry go; null when it has none. */
function goingTo({ to }: WindowWorkChange, idOf: Wanted['idOf']): string | null {
  return typeof to === 'string' ? idOf(to) : null;
}

/**
 * The change to ask the server for, over the lists as it last showed them.
 *
 * @remarks
 * Null when it is of an entry those lists do not hold: somebody removed it.
 */
export function workAsked(shown: WorkLists, wanted: Wanted): WorkAsked | null {
  return wanted.change.list === 'types' ? typeAsked(shown, wanted) : statusAsked(shown, wanted);
}

/**
 * The entry an addition or an edit left at the server; null after a removal.
 *
 * @remarks
 * The answer does not say which entry was added: it is the one with the name asked for, as no two of a list share one.
 */
export function workKept(kept: WorkLists, asked: WorkAsked): WorkEntry | null {
  if (asked.action === 'work.remove') return null;
  const isIt = (one: { readonly id: string; readonly name: string | null }): boolean =>
    asked.action === 'work.add' ? one.name === asked.entry.name : one.id === asked.was.id;
  if (asked.list === 'types') {
    const type = kept.types.find(isIt);
    return type === undefined ? null : { list: 'types', entry: type };
  }
  const status = kept.statuses.find(isIt);
  return status === undefined ? null : { list: 'statuses', entry: status };
}

/** The lists as shown with this one change in them, and nothing else that somebody changed at the server meanwhile. */
export function workShown(shown: WorkLists, asked: WorkAsked, entry: WorkEntry | null): WorkLists {
  if (entry !== null) return workWith(shown, entry);
  if (asked.action !== 'work.remove') return shown;
  return workWithout(
    shown,
    asked.list === 'types' ? { list: 'types', entry: asked.was } : { list: 'statuses', entry: asked.was },
  );
}
