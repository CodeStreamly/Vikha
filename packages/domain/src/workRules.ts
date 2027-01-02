// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What may be done to a workspace's statuses and types: work must be able to start and to finish in the workspace and in
 * every type, each level must keep a type, and two entries of a list never share a name.
 *
 * @remarks
 * The rules answer with kinds; the page says them in its reader's language. They are the design system's `GanttWork`.
 */
import type { TaskStatus } from './plan.ts';
import {
  WORK_LEVELS,
  WORK_MEANINGS,
  type WorkEntry,
  type WorkLists,
  type WorkMeaning,
  type WorkStatus,
} from './work.ts';

/** The statuses and types a workspace starts with; each is its own to rename or remove from then on. */
export const USUAL_WORK: WorkLists = {
  statuses: (['todo', 'progress', 'review', 'blocked', 'done', 'canceled'] as const).map((means) => ({
    id: means,
    name: null,
    means,
  })),
  types: (
    [
      ['epic', 'over'],
      ['story', 'task'],
      ['task', 'task'],
      ['bug', 'task'],
      ['subtask', 'sub'],
    ] as const
  ).map(([id, level]) => ({ id, name: null, level, statuses: null })),
};

/** The statuses the chart names. */
export const TASK_STATUSES = ['To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled'] as const;

/** What each status of the chart means. */
export const STATUS_MEANS: Readonly<Record<TaskStatus, WorkMeaning>> = {
  'To Do': 'todo',
  'In Progress': 'progress',
  'In Review': 'review',
  Blocked: 'blocked',
  Done: 'done',
  Canceled: 'canceled',
};

/** The meanings a new task can start with. */
const STARTS: readonly WorkMeaning[] = ['backlog', 'todo'];

/** What is wrong with a status or a type to be kept, by its field; nothing when it may be. */
export interface WorkProblem {
  /** It has no name, or another entry of its list has the same one. */
  readonly name?: 'empty' | 'taken';
  /** Work cannot both start and finish in the type's statuses. */
  readonly statuses?: 'ends';
}

/**
 * Why a status or a type cannot go: it is the last to start or to finish work with, or the last of its level; or a type
 * could not start or finish without it.
 */
export type WorkStuck = { readonly why: 'last' } | { readonly why: 'type'; readonly type: string };

/** The lists in the order they are shown: by what the statuses mean and where the types stand, else as they come. */
export function workInOrder({ statuses, types }: WorkLists): WorkLists {
  return {
    statuses: WORK_MEANINGS.flatMap((means) => statuses.filter((status) => status.means === means)),
    types: WORK_LEVELS.flatMap((level) => types.filter((type) => type.level === level)),
  };
}

/** Whether work can both start and finish in these statuses. */
function canEnd(statuses: readonly WorkStatus[]): boolean {
  return statuses.some(({ means }) => STARTS.includes(means)) && statuses.some(({ means }) => means === 'done');
}

/** Those of the statuses that a type goes through. */
function among(statuses: readonly WorkStatus[], own: readonly string[]): WorkStatus[] {
  return statuses.filter(({ id }) => own.includes(id));
}

/** A name as it is compared: neither its spaces around nor the case of its letters tells two apart. */
export function compared(name: string | null): string {
  return (name ?? '').trim().toLowerCase();
}

/** Whether every workspace started with an entry of this id in this list. */
function isUsual({ list, entry: { id } }: WorkEntry): boolean {
  return USUAL_WORK[list].some((usual) => usual.id === id);
}

/** What is wrong with the name of the entry in the lists; null when nothing is. */
function nameProblem(work: WorkLists, about: WorkEntry): 'empty' | 'taken' | null {
  const name = compared(about.entry.name);
  if (name === '') return isUsual(about) ? null : 'empty';
  const others = [...work[about.list]].filter(({ id }) => id !== about.entry.id);
  return others.some((other) => compared(other.name) === name) ? 'taken' : null;
}

/** What is wrong with keeping this status or type in the lists, added or in place of the one with its id. */
export function workProblem(work: WorkLists, about: WorkEntry): WorkProblem {
  const name = nameProblem(work, about);
  const own = about.list === 'types' ? about.entry.statuses : null;
  return {
    ...(name === null ? {} : { name }),
    ...(own === null || canEnd(among(work.statuses, own)) ? {} : { statuses: 'ends' }),
  };
}

/** The status a change is of, and the one that takes its place in the types where it goes; null when none does. */
interface StatusLeft {
  readonly status: string;
  readonly instead: string | null;
}

/** Why the workspace, or a type that names this status, could not work with these statuses; null when both can. */
function stuckWith(
  { types }: WorkLists,
  statuses: readonly WorkStatus[],
  { status, instead }: StatusLeft,
): WorkStuck | null {
  if (!canEnd(statuses)) return { why: 'last' };
  const taking = instead ?? status;
  const stuck = types.find(
    ({ statuses: own }) => own?.includes(status) === true && !canEnd(among(statuses, [...own, taking])),
  );
  return stuck === undefined ? null : { why: 'type', type: stuck.id };
}

/** Why the status or the type cannot be removed, the status named taking its place in the types; null when it can. */
export function removalStuck(
  work: WorkLists,
  { list, entry }: WorkEntry,
  instead: string | null = null,
): WorkStuck | null {
  if (list === 'types') {
    const isLast = !work.types.some(({ id, level }) => id !== entry.id && level === entry.level);
    return isLast ? { why: 'last' } : null;
  }
  return stuckWith(
    work,
    work.statuses.filter(({ id }) => id !== entry.id),
    { status: entry.id, instead },
  );
}

/** Which end of work a status of this meaning is; null when it is neither. */
function endOf(means: WorkMeaning): 'start' | 'finish' | null {
  if (means === 'done') return 'finish';
  return STARTS.includes(means) ? 'start' : null;
}

/**
 * Why the status cannot come to mean this; null when it can.
 *
 * @remarks
 * Asked only of a status work starts or finishes in that would do so no more, so lists already without an end do not
 * lock their other statuses.
 */
export function meaningStuck(work: WorkLists, changed: WorkStatus): WorkStuck | null {
  const was = endOf(work.statuses.find(({ id }) => id === changed.id)?.means ?? changed.means);
  if (was === null || was === endOf(changed.means)) return null;
  return stuckWith(
    work,
    work.statuses.map((status) => (status.id === changed.id ? changed : status)),
    { status: changed.id, instead: null },
  );
}

/** The ids of where the tasks of a removed status or type may go: any other status, another type of its level. */
export function removalTargets(work: WorkLists, { list, entry }: WorkEntry): string[] {
  const others = list === 'types' ? work.types.filter(({ level }) => level === entry.level) : work.statuses;
  return [...others].map(({ id }) => id).filter((id) => id !== entry.id);
}

/** The list with the entry in the place of the one with its id, or at the end. */
export function put<Entry extends { readonly id: string }>(list: readonly Entry[], entry: Entry): Entry[] {
  const isKept = list.some(({ id }) => id === entry.id);
  return isKept ? list.map((one) => (one.id === entry.id ? entry : one)) : [...list, entry];
}

/** The entry with its name as it is kept: trimmed, null for one of spaces alone. */
export function trimmedWork<Entry extends { readonly name: string | null }>(entry: Entry): Entry {
  const name = (entry.name ?? '').trim();
  return { ...entry, name: name === '' ? null : name };
}

/** The lists once the status or the type is kept, added or in place of the one with its id. */
export function workWith({ statuses, types }: WorkLists, { list, entry }: WorkEntry): WorkLists {
  return workInOrder(
    list === 'types'
      ? { statuses, types: put(types, trimmedWork(entry)) }
      : { statuses: put(statuses, trimmedWork(entry)), types },
  );
}

/** The statuses a type goes through once this one is gone, the one named in its place unless the type has it. */
function throughWithout(own: readonly string[], id: string, instead: string | null): string[] {
  const next = instead === null || own.includes(instead) ? [] : [instead];
  return own.flatMap((status) => (status === id ? next : [status]));
}

/**
 * The lists once the status or the type is removed: no type names a removed status any more, and each that went through
 * it goes through the one named in its place, where one is.
 */
export function workWithout(
  { statuses, types }: WorkLists,
  { list, entry: { id } }: WorkEntry,
  instead: string | null = null,
): WorkLists {
  if (list === 'types') return workInOrder({ statuses, types: types.filter((type) => type.id !== id) });
  return workInOrder({
    statuses: statuses.filter((status) => status.id !== id),
    types: types.map((type) => ({
      ...type,
      statuses: type.statuses === null ? null : throughWithout(type.statuses, id, instead),
    })),
  });
}
