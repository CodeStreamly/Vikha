// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every problem of a plan, by the rules the design system states (`GanttRules.warnings`): found once, on the server,
 * for the page and for an agent alike.
 *
 * @remarks
 * It reads only the plan it is given, and where the tasks stand that hours in it were logged on, so over a plan already
 * narrowed to a person's rights neither a problem nor their number tells of anything beyond them. The rules read every task, a person's load counting all their projects; only
 * then do the problems of the projects switched off in Settings go, as on the page.
 */
import { dayNumber } from './days.ts';
import { dateProblems } from './dateProblems.ts';
import { earnedValueOf, type EarnedValue } from './earnedValue.ts';
import { loadOf, overCapacity, type OverCapacity } from './load.ts';
import { paymentProblems } from './paymentProblems.ts';
import { taskPlacesOf, type TaskPlaces } from './taskPlaces.ts';
import type { GanttItem, GanttPlan } from './plan.ts';
import { factsOf } from './planFacts.ts';
import { itemProblem, type Problem } from './problem.ts';
import { projectsOff } from './problemDecisions.ts';
import type { ProblemSettings } from './problemSettings.ts';
import { duplicates, stateProblems } from './stateProblems.ts';

/** An index below this is a problem: ten per cent off the plan. */
const INDEX_LIMIT = 0.9;

/** The fewest hours planned, or spent, an index is judged on: a working day. */
const LEAST_JUDGED_HOURS = 8;

/** Whether an index on this many hours says a problem. */
function isLow(index: number | null, hours: number): boolean {
  return (index ?? 1) < INDEX_LIMIT && hours >= LEAST_JUDGED_HOURS;
}

/** Which sentence tells of a milestone's value: behind its plan, over its hours, or both; null when it is neither. */
function lowCase({ planned, actual, spi, cpi }: EarnedValue): string | null {
  const [isBehind, isOver] = [isLow(spi, planned), isLow(cpi, actual)];
  if (isBehind && isOver) return 'lowEvm';
  if (isBehind) return 'lowSpi';
  return isOver ? 'lowCpi' : null;
}

/** `lowEvm`: an open milestone is behind its plan, over its hours, or both, told in one problem. */
function lowValue(plan: GanttPlan, items: readonly GanttItem[], { ongoing }: ProblemSettings): Problem[] {
  const valueOf = earnedValueOf(plan, ongoing);
  const open = items.filter(({ type, loe: isEndless, cat }) => type === 'epic' && isEndless !== true && cat !== 'done');
  return open.flatMap((item) => {
    const value = valueOf({ milestone: item.key });
    const msg = value === null ? null : lowCase(value);
    if (value === null || msg === null) return [];
    const { planned: pv, earned: ev, actual: ac, spi, cpi } = value;
    return [itemProblem(item, 'lowEvm', { msg, args: { ms: item.title, spi, cpi, ev, pv, ac, basis: 'hours' } })];
  });
}

/** The plan with the work of the projects the check of the norm is switched off for nobody's, and no hours logged on it. */
function judgedOnNorm(plan: GanttPlan, places: TaskPlaces): GanttPlan {
  const off = projectsOff('overNorm', plan.checks);
  const standing = [...places, ...taskPlacesOf(plan.items)];
  const left = new Set(standing.filter(([, project]) => project !== null && off.has(project)).map(([key]) => key));
  return {
    ...plan,
    items: plan.items.map((item) => (left.has(item.key) ? { ...item, assignee: null } : item)),
    worklogs: plan.worklogs.filter(({ key }) => !left.has(key)),
  };
}

/**
 * `overNorm`: a person's week holds more than Settings allows of their norm, once for each person and week.
 *
 * @remarks
 * A week is judged without the hours of the projects this check is switched off for, and told with them, as the
 * person's load shows it.
 */
function overNorm(plan: GanttPlan, { load, places = new Map() }: ProblemSettings): Problem[] {
  const judged = loadOf(judgedOnNorm(plan, places), load);
  const isOver = ({ person, week }: OverCapacity): boolean =>
    plan.people.some((one) => one.id === person && judged(one)(week).tone === 'over');
  const weeks = overCapacity(plan, load).filter(isOver);
  return weeks.map(({ person, week, hours: planned, norm }) => {
    const monday = dayNumber(week);
    const id = `overNorm:${person}:${String(monday)}`;
    return { id, rule: 'overNorm', msg: 'overNorm', person, monday, args: { planned, week, norm } };
  });
}

/**
 * `charterMissing`: work of a project, not one without end, has begun with no charter or one in draft.
 *
 * @remarks
 * A plan with no `charters` at all is of a Vikha that keeps none, so there is none to miss; one that holds them, even
 * an empty list, is asked.
 */
function charterMissing({ projects, items, charters }: GanttPlan, { ongoing }: ProblemSettings): Problem[] {
  if (charters === undefined) return [];
  const approved = new Set(charters.filter(({ state }) => state !== 'draft').map(({ project }) => project));
  const begun = new Set(
    items.filter(({ type, cat }) => type !== 'epic' && cat !== 'todo').map(({ project }) => project),
  );
  return projects
    .filter(({ id }) => begun.has(id) && !approved.has(id) && !ongoing.has(id))
    .map(({ id, name }) => {
      const rule = 'charterMissing';
      return { id: `${rule}:${id}`, rule, msg: rule, charter: id, project: id, args: { name } };
    });
}

/** Whether a project has a milestone or something left to do. */
function isAlive(items: readonly GanttItem[], project: string): boolean {
  return items.some(
    (item) => item.project === project && (item.type === 'epic' ? item.loe !== true : item.cat !== 'done'),
  );
}

/** The projects Settings switches off: those named, and those with nothing left when it hides them. */
function switchedOff(
  { projects, items }: GanttPlan,
  settings: ProblemSettings,
): ReadonlySet<string | null | undefined> {
  const empty = projects.map(({ id }) => id).filter((id) => settings.isEmptyHidden && !isAlive(items, id));
  return new Set([...settings.hiddenProjects, ...empty]);
}

/** Every problem of the plan on its day, by these settings. */
export function problemsOf(plan: GanttPlan, settings: ProblemSettings): Problem[] {
  const facts = factsOf(plan);
  const live = plan.items.filter(({ status, invoice }) => status !== 'Canceled' && invoice !== true);
  const found = [
    ...live.flatMap((item) => [...dateProblems(item, [facts, settings]), ...stateProblems(item, facts)]),
    ...duplicates(live),
    ...lowValue(plan, live, settings),
    ...overNorm(plan, settings),
    ...paymentProblems(facts),
    ...charterMissing(plan, settings),
  ];
  const hidden = switchedOff(plan, settings);
  return found.filter(({ project }) => !hidden.has(project));
}
