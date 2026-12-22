// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of how the tasks are kept: a status its sub-tasks or milestone contradict, no estimate, no hours, hours
 * of somebody else, or the same work entered twice.
 *
 * @remarks
 * The design system's checks of the same names in `GanttRules.warnings`, on a task that is neither canceled nor an
 * invoice.
 */
import { tenth } from './capacity.ts';
import { dayNumber } from './days.ts';
import type { GanttItem } from './plan.ts';
import type { PlanFacts } from './planFacts.ts';
import { itemProblem, type Problem } from './problem.ts';

/** How many days after its closing a task with no hours is still told of. */
const CLOSED_LATELY_DAYS = 30;

/** How many days apart two tasks of one title are the same work started again, not one entered in parts. */
const AGAIN_AFTER_DAYS = 7;

/** How many keys a problem of many tasks names. */
const KEYS_NAMED = 3;

/** The end of the title of a task that gathers meetings: nobody estimates it. */
const MEETINGS = '— Meetings';

/** `epicDoneOpen`: a milestone is done while work under it is open. */
function epicDoneOpen(item: GanttItem, { plan }: PlanFacts): Problem[] {
  if (item.type !== 'epic' || item.cat !== 'done') return [];
  const open = plan.items.filter(
    ({ epic, type, cat, status }) => epic === item.key && type !== 'subtask' && cat !== 'done' && status !== 'Canceled',
  );
  if (open.length === 0) return [];
  const named = open.slice(0, KEYS_NAMED).map(({ key }) => key);
  return [itemProblem(item, 'epicDoneOpen', { args: { ms: item.title, n: open.length, keys: named.join(', ') } })];
}

/** All the hours these people logged. */
function sumOf(logged: ReadonlyMap<string, number>): number {
  return [...logged.values()].reduce((sum, hours) => sum + hours, 0);
}

/** `doneNoHours`: it closed lately with no hours logged on it or right under it. */
function doneNoHours(item: GanttItem, { plan, logged, children }: PlanFacts): Problem[] {
  const { type, cat, closed, key } = item;
  if (type === 'epic' || cat !== 'done' || closed === null) return [];
  if (dayNumber(plan.today) - dayNumber(closed) > CLOSED_LATELY_DAYS) return [];
  const hasHours = [item, ...children(key)].some((one) => sumOf(logged(one.key)) > 0);
  return hasHours ? [] : [itemProblem(item, 'doneNoHours', { args: { date: closed } })];
}

/** `hoursElsewhere`: more than half of a sub-task's hours are not its assignee's; told with who logged the most. */
function hoursElsewhere(item: GanttItem, { logged }: PlanFacts): Problem[] {
  const { type, assignee, key } = item;
  if (type !== 'subtask' || assignee === null) return [];
  const hours = logged(key);
  const total = sumOf(hours);
  const others = total - (hours.get(assignee) ?? 0);
  const [most] = [...hours].filter(([person]) => person !== assignee).sort(([, one], [, other]) => other - one);
  if (most === undefined || others <= total / 2) return [];
  const args = { person: most[0], assignee, hours: tenth(others), total: tenth(total) };
  return [itemProblem(item, 'hoursElsewhere', { args })];
}

/** `parentMismatch`: a task is done over an open sub-task, or open over sub-tasks all done. */
function parentMismatch(item: GanttItem, { children }: PlanFacts): Problem[] {
  if (item.type === 'subtask' || item.type === 'epic') return [];
  const below = children(item.key).filter(({ status }) => status !== 'Canceled');
  const open = below.filter(({ cat }) => cat !== 'done');
  if (item.cat === 'done') return open.length > 0 ? [itemProblem(item, 'parentMismatch', { msg: 'doneOpenSub' })] : [];
  const isDoneBelow = below.length > 0 && open.length === 0;
  return isDoneBelow ? [itemProblem(item, 'parentMismatch', { msg: 'subsDoneOpen' })] : [];
}

/** `noEstimate`: a sub-task is in work with no estimate. */
function noEstimate(item: GanttItem): Problem[] {
  const { type, cat, estimate, title } = item;
  if (type !== 'subtask' || cat !== 'progress' || estimate !== null || title.endsWith(MEETINGS)) return [];
  return [itemProblem(item, 'noEstimate', {})];
}

/** The problems of how this task is kept. */
export function stateProblems(item: GanttItem, facts: PlanFacts): Problem[] {
  const rules = [epicDoneOpen, doneNoHours, hoursElsewhere, parentMismatch, noEstimate];
  return rules.flatMap((rule) => rule(item, facts));
}

/** `duplicate`: open work of the title of earlier open work of its project, made a week or more after the first. */
export function duplicates(items: readonly GanttItem[]): Problem[] {
  const firsts = new Map<string, { readonly key: string; readonly created: string }>();
  const open = items.flatMap((item) => {
    const isWork = item.type !== 'epic' && item.type !== 'subtask' && item.cat !== 'done';
    return isWork && item.created !== null ? [{ item, created: item.created }] : [];
  });
  open.sort((one, other) => dayNumber(one.created) - dayNumber(other.created));
  return open.flatMap(({ item, created }) => {
    const { key, project, title } = item;
    const work = JSON.stringify([project, title.trim().toLowerCase()]);
    const first = firsts.get(work) ?? { key, created };
    firsts.set(work, first);
    if (dayNumber(created) - dayNumber(first.created) < AGAIN_AFTER_DAYS) return [];
    return [itemProblem(item, 'duplicate', { args: { of: first.key, title, date: first.created } })];
  });
}
