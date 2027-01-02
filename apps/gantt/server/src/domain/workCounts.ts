// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How many tasks stand in each of a workspace's statuses and are of each of its types, as its settings show it.
 *
 * @remarks
 * A task read from a tracker names no status or type of the workspace: it is counted in the one that means what the
 * task's own does, else in the nearest there is; one kept in Vikha names its own. The rule is the design system's (`GanttWork.used`); a test compares them.
 */
import type {
  GanttItem,
  TaskStatus,
  WorkEntry,
  WorkLevel,
  WorkLists,
  WorkMeaning,
  WorkStatus,
  WorkType,
} from '@vikha/domain';

/** The meanings a task's status is looked for under, the nearest first. */
const NEAREST: Readonly<Record<TaskStatus, readonly WorkMeaning[]>> = {
  'To Do': ['todo'],
  'In Progress': ['progress', 'review', 'waiting'],
  'In Review': ['review', 'progress'],
  Blocked: ['blocked', 'progress', 'waiting'],
  Done: ['done'],
  Canceled: ['canceled', 'done'],
};

/** The lists with how many tasks each entry has. */
export interface CountedWork {
  readonly statuses: readonly (WorkStatus & { readonly tasks: number })[];
  readonly types: readonly (WorkType & { readonly tasks: number })[];
}

/** The first status of the first of these meanings any has, else the first of the list. */
export function nearestStatus(
  statuses: readonly WorkStatus[],
  meanings: readonly WorkMeaning[],
): WorkStatus | undefined {
  return [...meanings.flatMap((means) => statuses.filter((one) => one.means === means)), ...statuses][0];
}

/** The status the task stands in; when none is near what its own means, the first of the list, which work starts in. */
export function standsIn({ statuses }: WorkLists, { status, state }: GanttItem): WorkStatus | undefined {
  if (state !== undefined) return statuses.find(({ id }) => id === state);
  return nearestStatus(statuses, NEAREST[status]);
}

/** The level a task of this type of the tracker's is on. */
function levelOf(type: GanttItem['type']): WorkLevel {
  if (type === 'epic') return 'over';
  return type === 'subtask' ? 'sub' : 'task';
}

/** The type the task is of: the starting one of its word, else the first of its level. */
export function isOf({ types }: WorkLists, { type, kind }: GanttItem): WorkType | undefined {
  if (kind !== undefined) return types.find(({ id }) => id === kind);
  return types.find(({ id }) => id === type) ?? types.find(({ level }) => level === levelOf(type));
}

/** Those that have this status or this type; work that never ends and an invoice are no tasks. */
export function itemsWith(work: WorkLists, items: readonly GanttItem[], { list, entry }: WorkEntry): GanttItem[] {
  const has = list === 'types' ? isOf : standsIn;
  return items.filter((item) => item.loe !== true && item.invoice !== true && has(work, item)?.id === entry.id);
}

/** How many tasks have this status or this type. */
export function tasksWith(work: WorkLists, items: readonly GanttItem[], about: WorkEntry): number {
  return itemsWith(work, items, about).length;
}

/** The lists with how many of these tasks each entry has. */
export function workCounted(work: WorkLists, items: readonly GanttItem[]): CountedWork {
  return {
    statuses: work.statuses.map((entry) => ({ ...entry, tasks: tasksWith(work, items, { list: 'statuses', entry }) })),
    types: work.types.map((entry) => ({ ...entry, tasks: tasksWith(work, items, { list: 'types', entry }) })),
  };
}
