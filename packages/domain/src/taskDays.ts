// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day a task's work began, counted from what is known of it: its hours, its moves and how it was made.
 *
 * @remarks
 * It reads what each status meant, never what it was called, so a tracker's task and one kept in Vikha are counted by
 * the same rule. It is a fact of the past: a task put back to be started later keeps it.
 */
import type { IsoDate } from './days.ts';
import type { WorkMeaning } from './work.ts';

/** One move of a task: its day, and what the status it left and the one it came to meant. */
export interface StatusMove {
  readonly on: IsoDate;
  readonly from: WorkMeaning;
  readonly to: WorkMeaning;
}

/** What is known of a task that tells when its work began. */
export interface WorkKnown {
  /** The day it was made; null when its source does not say. */
  readonly made: IsoDate | null;
  /** What the status it was made in meant. */
  readonly madeAs: WorkMeaning;
  /** Its moves, in any order. */
  readonly moves: readonly StatusMove[];
  /** The first day hours were logged on it; null for none. */
  readonly firstHours: IsoDate | null;
}

/** The meanings of the statuses work has not begun in. */
const UNBEGUN: ReadonlySet<WorkMeaning> = new Set(['backlog', 'todo', 'blocked']);

/** The meanings of the statuses work goes on in. */
const WORKED_IN: ReadonlySet<WorkMeaning> = new Set(['progress', 'review', 'waiting']);

/** Whether work has not begun in a status of this meaning: nobody took it yet, or something stops it. */
export function isUnbegun(means: WorkMeaning): boolean {
  return UNBEGUN.has(means);
}

/** Whether this move shows the task being worked on: it comes to a status work goes on in, or leaves one. */
export function isOfWork({ from, to }: StatusMove): boolean {
  return WORKED_IN.has(from) || WORKED_IN.has(to);
}

/** Whether the work is known to have begun by this move: it shows the work, or the task done straight from not begun. */
function isBeginning(move: StatusMove): boolean {
  return isOfWork(move) || (isUnbegun(move.from) && move.to === 'done');
}

/**
 * The day the work began: the first of its first hours, its first move that tells of work and, made in work already, the
 * day it was made; null while none of them is known.
 *
 * @remarks
 * A task made finished says nothing of its beginning by itself; opened into work later, it began the day it was opened.
 * One cancelled before anybody took it never began. A move that leaves work counts as one that comes to it: where the
 * coming was not told, the work is known to have begun by the day of the leaving.
 */
export function dayBegan({ made, madeAs, moves, firstHours }: WorkKnown): IsoDate | null {
  const known = [firstHours, WORKED_IN.has(madeAs) ? made : null, ...moves.filter(isBeginning).map(({ on }) => on)];
  const days: readonly IsoDate[] = known.filter((day) => day !== null).sort();
  return days[0] ?? null;
}
