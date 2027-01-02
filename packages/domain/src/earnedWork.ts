// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The estimated work of a scope and the hours logged on it, and what of them was planned, earned and spent by a day.
 *
 * @remarks
 * Each estimate counts once, as in the load. Planned: an estimate spread evenly over the working days where the work
 * stands, the whole of it once they have passed; work nobody gave a day is planned for none, so it is never behind.
 * Earned: a fifth once the work has started (its first logged hour, else its status; blocked, only if it was begun
 * before), the whole once it is done.
 * Spent: every hour logged on the scope's tasks, estimated or not.
 */
import { tenth } from './capacity.ts';
import { dayNumber, workingDays } from './days.ts';
import type { GanttItem, GanttPlan, Worklog } from './plan.ts';
import type { ProblemSettings } from './problemSettings.ts';
import { workBegan, type WorkStanding } from './workBegan.ts';
import { indexOf, placeOf, type PlanIndex, type WorkItem } from './workload.ts';

/** What earned value is asked of: the company, these projects, a milestone, or a task with those right under it. */
export type ValueScope =
  | { readonly all: true }
  | { readonly projects: readonly string[] }
  | { readonly milestone: string }
  | { readonly task: string };

/** What of a plan's item earned value reads. */
type ValueItem = WorkItem & WorkStanding & Pick<GanttItem, 'title' | 'project' | 'closed'>;

/**
 * What of a plan earned value reads.
 *
 * @remarks
 * Only those fields, so the page passes the design system's wider plan as it is.
 */
export interface ValuePlan extends Pick<GanttPlan, 'today'> {
  readonly items: readonly ValueItem[];
  readonly worklogs?: readonly Worklog[];
}

/** The projects run without end: their work has no schedule to judge. */
export type Ongoing = ProblemSettings['ongoing'];

/** One estimate, by day numbers. */
interface Piece {
  readonly estimate: number;
  /** The days it is planned over; both the plan's own day for work that stands nowhere, which is planned for none. */
  readonly from: number;
  readonly to: number;
  readonly isPlaced: boolean;
  /** The day its work started and the day it was done; infinity for not yet. */
  readonly startedOn: number;
  readonly doneOn: number;
  /** Whether it stands somewhere in a project with an end, so its schedule says something. */
  readonly isDated: boolean;
}

/** Hours logged on a day number. */
interface Logged {
  readonly day: number;
  readonly hours: number;
}

/** The work of a scope: its estimates and the hours logged on its tasks. */
export interface EarnedWork {
  readonly pieces: readonly Piece[];
  readonly logs: readonly Logged[];
}

/** The share of an estimate earned when its work starts. */
const EARNED_AT_START = 0.2;

/** The hours each gives, in their order, summed to a tenth. */
function hoursOf<T>(all: readonly T[], hoursIn: (one: T) => number): number {
  return tenth(all.reduce((sum, one) => sum + hoursIn(one), 0));
}

/** The hours of these estimates planned by the end of this day. */
export function plannedBy(pieces: readonly Piece[], day: number): number {
  return hoursOf(
    pieces.filter(({ isPlaced }) => isPlaced),
    ({ estimate, from, to }) =>
      day >= to ? estimate : (estimate * workingDays(from, day)) / Math.max(1, workingDays(from, to)),
  );
}

/** The hours of these estimates earned by the end of this day. */
export function earnedBy(pieces: readonly Piece[], day: number): number {
  return hoursOf(pieces, ({ estimate, startedOn, doneOn }) => {
    if (doneOn <= day) return estimate;
    return startedOn <= day ? estimate * EARNED_AT_START : 0;
  });
}

/** The hours logged by the end of this day. */
export function spentBy(logs: readonly Logged[], day: number): number {
  return hoursOf(logs, (log) => (log.day <= day ? log.hours : 0));
}

/** Whether the scope asks for this task. */
function isAsked(scope: ValueScope, { key, parent, epic, project }: ValueItem): boolean {
  if ('milestone' in scope) return epic === scope.milestone;
  if ('task' in scope) return key === scope.task || parent === scope.task;
  return 'all' in scope || scope.projects.some((id) => id === project);
}

/** Whether an item is work, whatever its state: neither a milestone nor an invoice, and not canceled. */
function isWork({ type, invoice, status }: ValueItem): boolean {
  return type !== 'epic' && invoice !== true && status !== 'Canceled';
}

/** The first day number an hour was logged on each task. */
function firstLogs(worklogs: readonly Worklog[]): ReadonlyMap<string, number> {
  const first = new Map<string, number>();
  for (const { key, date } of worklogs) {
    const day = dayNumber(date);
    first.set(key, Math.min(day, first.get(key) ?? day));
  }
  return first;
}

/** The plan read once for every scope. */
interface Read {
  readonly today: number;
  readonly index: PlanIndex;
  readonly firstLog: ReadonlyMap<string, number>;
  readonly ongoing: Ongoing;
}

/** The day work with no hour logged started, by its status: its first planned day, today at the latest. */
function startedByStatus(item: ValueItem, from: number, today: number): number {
  const hasStarted = item.status === 'Blocked' ? workBegan(item) : item.cat !== 'todo';
  return hasStarted ? Math.min(today, from) : Infinity;
}

/** The estimate of a task as a piece of work; none without one, or when a task under it has its own. */
function pieceOf(item: ValueItem, { today, index, firstLog, ongoing }: Read): Piece[] {
  if (!item.estimate || index.estimatedBelow.has(item.key)) return [];
  const place = placeOf(index, item);
  const [from, to] = place === null ? [today, today] : [dayNumber(place[0]), dayNumber(place[1])];
  const closed = item.closed === null ? to : dayNumber(item.closed);
  return [
    {
      ...{ estimate: item.estimate, from, to, isPlaced: place !== null },
      startedOn: firstLog.get(item.key) ?? startedByStatus(item, from, today),
      doneOn: item.cat === 'done' ? closed : Infinity,
      isDated: place !== null && !ongoing.has(item.project),
    },
  ];
}

/** The work of a scope of the plan, these projects run without end; null when nothing in it is estimated. */
export function earnedWorkOf(plan: ValuePlan, ongoing: Ongoing): (scope: ValueScope) => EarnedWork | null {
  const { items, worklogs = [] } = plan;
  const work = items.filter(isWork);
  const read = { today: dayNumber(plan.today), index: indexOf(items), firstLog: firstLogs(worklogs), ongoing };
  return (scope) => {
    const asked = work.filter((item) => isAsked(scope, item));
    const pieces = asked.flatMap((item) => pieceOf(item, read));
    if (pieces.length === 0) return null;
    const keys = new Set(asked.map(({ key }) => key));
    const logs = worklogs.filter(({ key }) => keys.has(key));
    return { pieces, logs: logs.map(({ date, hours }) => ({ day: dayNumber(date), hours })) };
  };
}
