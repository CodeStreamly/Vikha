// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of a task's days: past its milestone, its parent or its own due day, before what it waits for, with no day
 * at all, with nobody assigned while it runs or its milestone nears, on its assignee's day off, or blocked too long.
 *
 * @remarks
 * The design system's checks of the same names in `GanttRules.warnings`, on a task that is neither canceled nor an
 * invoice.
 */
import { wholeDaysOff } from './capacity.ts';
import { dayNumber, isoDay, workingDays } from './days.ts';
import { milestoneDay, milestoneOf, overdueSince } from './overdue.ts';
import type { GanttItem, GanttPlan } from './plan.ts';
import type { PlanFacts } from './planFacts.ts';
import { waitsOf } from './planLinks.ts';
import { isLater, itemProblem, type Problem } from './problem.ts';
import type { ProblemSettings } from './problemSettings.ts';
import { workdaysOf } from './workingWeek.ts';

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

/**
 * `beforeBlocker`: open work starts before an open task it begins after the end of has ended, once for each.
 *
 * @remarks
 * Its id names the blocker too, so each of a task's several can be said not to be a problem by itself.
 */
function beforeBlocker(item: GanttItem, [facts]: Within): Problem[] {
  const { start, type } = item;
  if (start === null || type === 'subtask' || item.cat === 'done') return [];
  return facts.blockers(item.key).flatMap(({ key: blocker, due, status, cat }) => {
    if (due === null || due < start || status === 'Canceled' || cat === 'done') return [];
    const problem = itemProblem(item, 'beforeBlocker', { args: { start, blocker, blockerDue: due } });
    return [{ ...problem, id: `${problem.id}:${blocker}` }];
  });
}

/** `noMilestoneDate`: an open milestone has no due day, and is neither ongoing, of a project without end, nor said to need none. */
function noMilestoneDate(item: GanttItem, [facts, { ongoing }]: Within): Problem[] {
  if (item.type !== 'epic' || item.cat === 'done' || item.loe === true) return [];
  if (item.due !== null || ongoing.has(item.project) || facts.isMarked(item, 'noDate')) return [];
  return [itemProblem(item, 'noMilestoneDate', { args: { ms: item.title } })];
}

/** Which sentence tells of a milestone this many days ahead: near, today or past. */
function nearCase(days: number): string {
  if (days < 0) return 'noOnePast';
  return days === 0 ? 'noOneToday' : 'noOneNear';
}

/** Whether nobody is assigned to this open work: never said of a milestone, of ongoing work, or of the team's own. */
function isNobodys(item: GanttItem, facts: PlanFacts): boolean {
  const { type, cat, assignee, ...marks } = item;
  if (type === 'epic' || marks.loe === true || cat === 'done') return false;
  return assignee === null && !facts.isMarked(item, 'shared');
}

/**
 * `noAssignee`: nobody is assigned to open work in progress, or to open work whose milestone is near, today or past.
 *
 * @remarks
 * It is one problem of the task whichever its reason, so its id names no case.
 */
function noAssignee(item: GanttItem, [facts, { soonDays }]: Within): Problem[] {
  if (!isNobodys(item, facts)) return [];
  const nobody = itemProblem(item, 'noAssignee', {});
  if (item.cat === 'progress') return [{ ...nobody, msg: 'noOneRunning', args: { why: 'running' } }];
  const msDue = milestoneDay(milestoneOf(item, facts.item));
  if (msDue === null) return [];
  const n = dayNumber(msDue) - dayNumber(facts.plan.today);
  return n > soonDays ? [] : [{ ...nobody, msg: nearCase(n), args: { why: 'near', n, msDue } }];
}

/** `overdue`: its due day, or with none its open milestone's, has passed and it is not done (`overdueSince`). */
function overdue(item: GanttItem, [facts]: Within): Problem[] {
  const { due, status } = item;
  const day = overdueSince(item, facts.plan.today, facts.item);
  if (day === null) return [];
  const told = due === null ? { msg: 'overdueByMs', args: { msDue: day, status } } : { args: { due, status } };
  return [itemProblem(item, 'overdue', told)];
}

/** Whether a sub-task of the same person carries the days of this task, so their days off are told there. */
function isCarriedBelow({ key, assignee }: GanttItem, facts: PlanFacts): boolean {
  return facts
    .children(key)
    .some((child) => child.assignee === assignee && child.start !== null && child.due !== null && child.cat !== 'done');
}

/** Whether this person works on a day: by the week set for them, else Monday to Friday. */
function isWorkday(person: string, { people }: GanttPlan): (day: number) => boolean {
  const known = people.find(({ id }) => id === person) ?? { id: person, norm: 0 };
  return workdaysOf(known, undefined).isOn;
}

/** The days an open task's assignee, not switched off in Settings, works by their week and is off within its own dates. */
function daysOffWithin(item: GanttItem, [{ plan }, { load }]: Within): number[] {
  const { type, cat, start, due, assignee } = item;
  if (type === 'epic' || cat === 'done' || start === null || due === null) return [];
  if (assignee === null || load.hiddenPeople.includes(assignee)) return [];
  const [from, to] = [dayNumber(start), dayNumber(due)];
  const isWorked = isWorkday(assignee, plan);
  const off = [...wholeDaysOff(plan, assignee)].sort((one, other) => one - other);
  return off.filter((day) => day >= from && day <= to && isWorked(day));
}

/** `dayOff`: work stands on a working day its assignee is off, told once with the first day and how many. */
function dayOff(item: GanttItem, within: Within): Problem[] {
  const off = daysOffWithin(item, within);
  const [first] = off;
  if (first === undefined || isCarriedBelow(item, within[0])) return [];
  const args = { person: item.assignee, date: isoDay(first), n: off.length };
  return [itemProblem(item, 'dayOff', off.length > 1 ? { args, msg: 'dayOffMany' } : { args })];
}

/** The word somebody left on why the task is blocked; null when there is none. */
function reasonOf({ blockedNote }: GanttItem): string | null {
  return (blockedNote ?? '') || null;
}

/**
 * `blockedLong`: it has been blocked for more working days than Settings allows, the day it was blocked not counted.
 *
 * @remarks
 * Not of a task that only waits for its turn: blocked with no word why, while an open link holds its start.
 */
function blockedLong(item: GanttItem, [{ plan, links }, { blockedLimit: limit }]: Within): Problem[] {
  const { key, status, type, blockedSince: since } = item;
  if (status !== 'Blocked' || type === 'subtask' || since === undefined) return [];
  const note = reasonOf(item);
  if (note === null && waitsOf(links, key, 'start').length > 0) return [];
  const days = workingDays(dayNumber(since) + 1, dayNumber(plan.today));
  return days > limit ? [itemProblem(item, 'blockedLong', { args: { n: days, limit, since, note } })] : [];
}

/** The rules of a task's days. */
const RULES = [afterMilestone, afterParent, beforeBlocker, noMilestoneDate, noAssignee, overdue, dayOff, blockedLong];

/** The problems of this task's days. */
export function dateProblems(item: GanttItem, within: Within): Problem[] {
  return RULES.flatMap((rule) => rule(item, within));
}
