// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The two days of the work of a task kept in Vikha, as its history tells them: how the work began and the day it closed.
 *
 * @remarks
 * Each line of a status says what both statuses meant when it was written, and one is written when a status comes to mean
 * work in another state (`taskLines.ts`), so a status renamed or given another meaning since changes no day. Hours are
 * logged on no task kept in Vikha, so none of them begins its work.
 */
import { drawnMeaning, isOfWork, type IsoDate, type StatusMove, type WorkMeaning } from '@vikha/domain';
import { dayOf } from './days.ts';
import type { OwnTask, OwnTaskTold } from './ownTasks.ts';
import type { Beginning } from './tasks.ts';

/** What of a task its two days are told by. */
type DaysKnown = Pick<OwnTask, 'made' | 'beganSaid' | 'closed'> & Pick<OwnTaskTold, 'history'>;

/** Whether work is over in a status of this meaning. */
export function isOver(means: WorkMeaning): boolean {
  return drawnMeaning(means).cat === 'done';
}

/** The move a line of a history tells; none of another field, nor of a status that says no meanings. */
function moveOf(line: OwnTaskTold['history'][number]): StatusMove[] {
  if (line.field !== 'status' || line.fromMeans === undefined || line.toMeans === undefined) return [];
  return [{ on: dayOf(line.at), from: line.fromMeans, to: line.toMeans }];
}

/** Whether the move closed the task, having been open, or opened it again. */
function isTurn({ from, to }: StatusMove): boolean {
  return isOver(from) !== isOver(to);
}

/**
 * The moves of the task, the last that closed it being of the day it closed, where Vikha never saw it worked on.
 *
 * @remarks
 * Such a task went to its end straight from not begun: the move shows no work of the day it was made on, only that the
 * work was over by then, and a person may say it was over earlier. A move that shows the work stays as it was seen.
 */
function movesOf({ history, closed }: Pick<DaysKnown, 'history' | 'closed'>): StatusMove[] {
  const moves = history.flatMap(moveOf);
  if (closed === null || moves.some(isOfWork)) return moves;
  const closing = moves.findLastIndex(isTurn);
  return moves.map((move, at) => (at === closing ? { ...move, on: closed } : move));
}

/**
 * How the work of the task began, its status meaning this now.
 *
 * @remarks
 * A task that never moved was made as what its status means now: where the status was given that meaning before a line was
 * written of it, nothing kept tells what it meant that day.
 */
export function ownBeginning(task: DaysKnown, means: WorkMeaning): Beginning {
  const moves = movesOf(task);
  return { made: dayOf(task.made.at), madeAs: moves[0]?.from ?? means, moves, said: task.beganSaid };
}

/**
 * The day a closed task was closed by Vikha's own count, before a person said another; `closed` is the day it says now.
 *
 * @remarks
 * The first line of the day since it last closed, or opened again, holds the day counted till then, and holds none when
 * the day was said as the task was closed: that day is then the line's own.
 */
export function closedCounted({ history, closed }: Pick<OwnTaskTold, 'history' | 'closed'>): IsoDate | null {
  const since = history.slice(history.findLastIndex((line) => moveOf(line).some(isTurn)) + 1);
  const [first] = since.flatMap((line) => (line.field === 'closed' ? [line] : []));
  if (first === undefined) return closed;
  return typeof first.from === 'string' ? first.from : dayOf(first.at);
}
