// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of a task's days: past its milestone, its parent or its own due day, before what blocks it, with no day
 * at all, on its assignee's day off, or blocked too long.
 *
 * @remarks
 * The design system's checks of the same names in `GanttRules.warnings`, on a task that is neither canceled nor an
 * invoice.
 */
import { wholeDaysOff } from './capacity.ts';
import { dayNumber, isoDay, isWeekend, workingDays } from './days.ts';
import { isOverdue } from './overdue.ts';
import type { GanttItem } from './plan.ts';
import type { PlanFacts } from './planFacts.ts';
import { isLater, itemProblem, type Problem } from './problem.ts';
import type { ProblemSettings } from './problemSettings.ts';

/** What a rule reads a task against. */
type Within = readonly [facts: PlanFacts, settings: ProblemSettings];

/** `afterMilestone`: open work ends after its milestone does; a milestone of ongoing work has no end. */
function afterMilestone(item: GanttItem, [facts]: Within): Problem[] {
  const milestone = facts.item(item.epic);
  if (item.type === 'subtask' || milestone === undefined || milestone.loe === true) return [];
  if (item.cat === 'done' || !isLater(item.due, milestone.due)) return [];
  return [itemProblem(item, 'afterMilestone', { args: { due: item.due, ms: milestone.title, msDue: milestone.due } })];
}

/** `afterParent`: an open sub-task ends after its parent. */
function afterParent(item: GanttItem, [facts]: Within): Problem[] {
  const parent = facts.item(item.parent);
  if (item.type !== 'subtask' || item.cat === 'done' || parent === undefined) return [];
  const args = { due: item.due, parent: parent.key, parentDue: parent.due };
  return isLater(args.due, args.parentDue) ? [itemProblem(item, 'afterParent', { args })] : [];
}

/** `beforeBlocker`: open work starts before a task that blocks it and is still open has ended, once for each. */
function beforeBlocker(item: GanttItem, [facts]: Within): Problem[] {
  const { start, type } = item;
  if (start === null || type === 'subtask' || item.cat === 'done') return [];
  return facts.blockers(item.key).flatMap(({ key: blocker, due, status, cat }) => {
    if (due === null || due < start || status === 'Canceled' || cat === 'done') return [];
    return [itemProblem(item, 'beforeBlocker', { args: { start, blocker, blockerDue: due } })];
  });
}

/** `noMilestoneDate`: an open milestone has no due day, and is neither ongoing, of a project without end, nor said to need none. */
function noMilestoneDate(item: GanttItem, [facts, { ongoing }]: Within): Problem[] {
  if (item.type !== 'epic' || item.cat === 'done' || item.loe === true) return [];
  if (item.due !== null || ongoing.has(item.project) || facts.isMarked(item, 'noDate')) return [];
  return [itemProblem(item, 'noMilestoneDate', { args: { ms: item.title } })];
}

/** `overdue`: its due day has passed and it is not done (`isOverdue`). */
function overdue(item: GanttItem, [{ plan }]: Within): Problem[] {
  const { due, status } = item;
  return isOverdue(item, plan.today) ? [itemProblem(item, 'overdue', { args: { due, status } })] : [];
}

/** Whether a sub-task of the same person carries the days of this task, so their days off are told there. */
function isCarriedBelow({ key, assignee }: GanttItem, facts: PlanFacts): boolean {
  return facts
    .children(key)
    .some((child) => child.assignee === assignee && child.start !== null && child.due !== null && child.cat !== 'done');
}

/** The working days of an open task's own dates that its assignee, not switched off in Settings, is off; none without. */
function daysOffWithin(item: GanttItem, [{ plan }, { load }]: Within): number[] {
  const { type, cat, start, due, assignee } = item;
  if (type === 'epic' || cat === 'done' || start === null || due === null) return [];
  if (assignee === null || load.hiddenPeople.includes(assignee)) return [];
  const [from, to] = [dayNumber(start), dayNumber(due)];
  const off = [...wholeDaysOff(plan.timeOff, assignee)].sort((one, other) => one - other);
  return off.filter((day) => day >= from && day <= to && !isWeekend(day));
}

/** `dayOff`: work stands on a working day its assignee is off, told once with the first day and how many. */
function dayOff(item: GanttItem, within: Within): Problem[] {
  const off = daysOffWithin(item, within);
  const [first] = off;
  if (first === undefined || isCarriedBelow(item, within[0])) return [];
  const args = { person: item.assignee, date: isoDay(first), n: off.length };
  return [itemProblem(item, 'dayOff', off.length > 1 ? { args, msg: 'dayOffMany' } : { args })];
}

/** `blockedLong`: it has been blocked for more working days than Settings allows, the day it was blocked not counted. */
function blockedLong(item: GanttItem, [{ plan }, { blockedLimit: limit }]: Within): Problem[] {
  const { status, type, blockedSince: since, blockedNote: note = null } = item;
  if (status !== 'Blocked' || type === 'subtask' || since === undefined) return [];
  const days = workingDays(dayNumber(since) + 1, dayNumber(plan.today));
  return days > limit ? [itemProblem(item, 'blockedLong', { args: { n: days, limit, note } })] : [];
}

/** The rules of a task's days. */
const RULES = [afterMilestone, afterParent, beforeBlocker, noMilestoneDate, overdue, dayOff, blockedLong];

/** The problems of this task's days. */
export function dateProblems(item: GanttItem, within: Within): Problem[] {
  return RULES.flatMap((rule) => rule(item, within));
}
