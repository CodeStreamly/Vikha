// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a task waits on: the tasks its links say hold its start, and whether nothing holds it up.
 *
 * @remarks
 * A finished or a canceled task waits on nothing and holds nobody up. One the plan does not hold is told by its key, since
 * nobody here knows it to be finished, and one closed to the reader by none.
 */
import { isOver, linksIn, waitsOf, type GanttItem, type GanttPlan } from '@vikha/domain';

/** The keys of the tasks each of these waits on to be started, each once; null for one closed to the reader. */
export function waitsOnIn(plan: Pick<GanttPlan, 'items' | 'links'>): (item: GanttItem) => readonly (string | null)[] {
  const links = linksIn(plan);
  return (item) => (isOver(item) ? [] : [...new Set(waitsOf(links, item.key, 'start').map(({ other }) => other))]);
}

/** Whether the task can be worked on now: it is not finished, waits on no task, and its status says no other reason to wait. */
export function isWaitingOnNothing(item: GanttItem, waitsOn: readonly (string | null)[]): boolean {
  return !isOver(item) && waitsOn.length === 0 && item.status !== 'Blocked' && item.column !== 'waiting';
}
