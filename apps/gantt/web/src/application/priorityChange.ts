// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change of the workspace's priorities, and of those a project works with, from what GanttApp tells to what the
 * server is asked.
 */
import type {
  PriorityAsked,
  PriorityChoice,
  PriorityDraft,
  PriorityGiving,
  PriorityMove,
  WorkPriority,
} from '@vikha/domain';
import {
  entrySeen,
  idsSeen,
  shownIn,
  toAlone,
  wantedIn,
  type WindowEntry,
  type WindowWork,
  type WindowWorkChange,
} from './windowWork.ts';

/** Where the tasks of a priority a project works with no more go, as GanttApp tells it. */
type WindowMove = Omit<PriorityMove, 'n'> & Partial<Pick<PriorityMove, 'n'>>;

/** What GanttApp tells of a project's choice beside the choice: the one it had, and where the tasks of the rest go. */
export interface WindowGiving {
  readonly seen?: PriorityChoice | null;
  readonly moves?: readonly WindowMove[];
}

/** The priority an entry is; null when it is another. */
function priorityIn(entry: WindowEntry): WorkPriority | null {
  return 'color' in entry ? { id: entry.id, name: entry.name, color: entry.color, note: entry.note } : null;
}

/**
 * A priority as it is to be kept; null when the lists have none.
 *
 * @remarks
 * It is said to be the one a new task gets only where this change makes it that: the lists say so of one that was it
 * already too, and saying it again would take back the one somebody chose since.
 */
function draftIn({ priorities = [], priority }: WindowWork, id: string, first: string | null): PriorityDraft | null {
  const wanted = wantedIn(priorities, id);
  if (wanted === undefined) return null;
  const { name, color, note } = wanted;
  return { name, color, note, ...(priority === id && first !== id ? { first: true } : {}) };
}

/** A priority added, or changed from what it was. */
function keptAsked(work: WindowWork, change: WindowWorkChange, first: string | null): PriorityAsked | null {
  const entry = draftIn(work, change.id, first);
  if (entry === null) return null;
  if (change.action === 'priority.add') return { action: change.action, entry };
  const seen = entrySeen(change);
  const was = seen && priorityIn(seen);
  return was && { action: 'priority.edit', was, entry };
}

/** The priorities in another order, over the one they stood in. */
function moveAsked(change: WindowWorkChange): PriorityAsked | null {
  const [{ order }, seen] = [change, idsSeen(change)];
  return order && seen ? { action: 'priority.move', order, seen } : null;
}

/** A priority removed, what its tasks get, and how many of them the person was told. */
function removalAsked(change: WindowWorkChange): PriorityAsked | null {
  const was = change.was && priorityIn(change.was);
  if (!was) return null;
  const { to = null, n = 0 } = change;
  return { action: 'priority.remove', was, to, n, ...shownIn(change, toAlone) };
}

/**
 * The change of the workspace's priorities to ask the server for; null when there is nothing to ask: no such priority,
 * or a change that does not say what was there.
 *
 * @remarks
 * `first` is the one the page was last told a new task gets, null when it was told of none: a form says it only where
 * it makes another one the first, so a colleague's choice stays.
 */
export function priorityAsked(work: WindowWork, change: WindowWorkChange, first: string | null): PriorityAsked | null {
  if (change.action === 'priority.move') return moveAsked(change);
  return change.action === 'priority.remove' ? removalAsked(change) : keptAsked(work, change, first);
}

/** A project's choice as the server takes it; null for all of the workspace's. */
function choiceIn(choice: PriorityChoice | null | undefined): PriorityChoice | null {
  return choice ? { ids: choice.ids, first: choice.first, notes: choice.notes } : null;
}

/** The priorities a project is given to ask the server for, over the choice it had. */
export function givingAsked(
  priorities: PriorityChoice | null | undefined,
  { seen, moves = [] }: WindowGiving,
): PriorityGiving {
  return {
    action: 'priority.give',
    seen: choiceIn(seen),
    priorities: choiceIn(priorities),
    moves: moves.map((move) => ({ from: move.from, to: move.to, n: move.n ?? 0, ...shownIn(move, toAlone) })),
  };
}
