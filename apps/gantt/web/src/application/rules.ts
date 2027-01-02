// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The domain's rules GanttApp is given (its `rules`), computed by the shared domain, so the page shows what the server
 * tells an agent.
 *
 * @remarks
 * A payment's expected day is the shared domain's `expectedDue`, in the design system's shape: its `from` is the day
 * the terms are counted from, the expected day less the payment's terms, and none by contract or with no day. The
 * bundle's payment checks (`payUnconfirmed`, `invoiceDate` and the rest) read that day through the seam, so they count by
 * it too. A person's weeks are the shared domain's `loadOf`, by the limits GanttApp gives (else the defaults) and the
 * hours a month it puts on a person from Settings. Earned value is in `earnedFigures.ts`.
 *
 * The problems are not computed here at all: the server finds them once, for the page and for an agent alike, and sends
 * them with the plan; each rule's check answers with those of the list that are its own, and a rule only the design
 * system knows finds none ({@link UNKNOWN_CHECKS}).
 *
 * @invariant a plan the server sends holds no agents' deliveries and no code reviews: the design system's own load adds
 *   the hours those ask of a person, the shared domain's does not, so it learns them before the plan carries any.
 */
import {
  addDays,
  criticalPathOf,
  dayNumber,
  expectedDue,
  isOverdue,
  isoDay,
  loadOf,
  loadRulesOf,
  PROBLEM_RULES,
} from '@vikha/domain';
import type { LoadRules, ProblemRule, WeekLoad as DomainWeek } from '@vikha/domain';
import type {
  DayNum,
  ExpectedDue,
  GanttCheckOptions,
  GanttDataShape,
  GanttItem,
  GanttPayment,
  GanttRulesHost,
  GanttTimeOffRecord,
  GanttWarning,
  WeekLoad,
} from '../../../design-system/index.d.ts';
import type { PlanProblems } from '../domain/plan.ts';
import { earnedFigures } from './earnedFigures.ts';

/** The limits GanttApp hands the load's rule: each left out is the default. */
type LoadLimits = Partial<Pick<GanttCheckOptions, 'loadUnder' | 'loadOver' | 'horizonWeeks'>>;

/**
 * A payment's expected day, its basis and the day its terms run from, by the shared domain's rule.
 *
 * @remarks
 * A payment that names no days to pay (`termsDays` null) has none to be expected on, unless its contract names the day.
 */
export function paymentDue(plan: GanttDataShape, payment: GanttPayment): ExpectedDue {
  const termsDays = payment.termsDays ?? 0;
  const { day, basis } = expectedDue(plan.items, { ...payment, termsDays });
  if (basis === 'contract' || day === null) return { day, basis, from: null };
  return { day: payment.termsDays === null ? null : day, basis, from: addDays(day, -termsDays) };
}

/** The load's rules on this plan: these limits and the hours a month its people carry. */
function rulesOn(plan: GanttDataShape, limits: LoadLimits): LoadRules {
  const hours = plan.people.flatMap(({ id, hoursMonth }) =>
    hoursMonth === undefined ? [] : [[id, hoursMonth] as const],
  );
  return { ...loadRulesOf({ ...limits }), hoursMonth: new Map(hours) };
}

/** A week of the shared domain in the design system's shape. */
function drawnWeek({ monday, time, loggedOn, hours: _hours, share, ...same }: DomainWeek): WeekLoad {
  const read = { past: time === 'past', current: time === 'current', util: share, over: same.tone === 'over' };
  return { ...same, ...read, monday: dayNumber(monday), items: [...loggedOn] };
}

/** Whether the last day of the time off is known. */
function hasLastDay(off: GanttTimeOffRecord): off is GanttTimeOffRecord & { to: string } {
  return off.to !== null;
}

/**
 * A person's weeks from these Mondays against their norm, by the shared domain's rule; none for one not in the plan.
 *
 * @remarks
 * GanttApp calls it with four arguments, one more than a function here takes: the last two are read as a rest.
 * Time off with no last day takes nothing from a week: the server keeps none such. Each field of the plan is read by its
 * name: GanttApp draws one plan over another, and a copy of such a plan lacks what stands on the plan under it.
 */
export function personWeeks(
  plan: GanttDataShape,
  id: string,
  ...[mondays, limits = {}]: [mondays: DayNum[], limits?: LoadLimits]
): WeekLoad[] {
  const { today, items, holidays, worklogs } = plan;
  const load = loadOf(
    { today, items, holidays, worklogs, timeOff: plan.timeOff.filter(hasLastDay) },
    rulesOn(plan, limits),
  );
  const people = plan.people.filter((person) => person.id === id);
  return people.flatMap((person) => mondays.map(isoDay).map(load(person)).map(drawnWeek));
}

/** The keys on the critical path of a milestone of the plan, by the shared domain's rule. */
export function criticalTasks(plan: GanttDataShape, milestone: string): Set<string> {
  return criticalPathOf({ items: plan.items, links: plan.links ?? [] }, milestone);
}

/** Whether the task is overdue on the day the page draws, by its day or its milestone's: the rule its problem is found by. */
export function isTaskOverdue(plan: GanttDataShape, item: GanttItem): boolean {
  return isOverdue(item, plan.today, (key) => (key === null ? undefined : plan.byKey[key]));
}

/**
 * The problems of this rule among those the server sent with the plan; none on a plan it sent none with.
 *
 * @remarks
 * GanttApp narrows and copies the plan it is given and keeps every field on it, so the list reaches the check with it.
 */
export function problemsOfRule(plan: GanttDataShape & Partial<PlanProblems>, rule: ProblemRule): GanttWarning[] {
  return (plan.problems ?? []).filter((problem) => problem.rule === rule);
}

/**
 * The checks the design system makes and the server does not: each finds nothing, so a person is told of no problem the
 * server's counts and an agent do not know.
 *
 * @knownIssue scope - work that will end after its due day is not found (VH-777)
 * @knownIssue scope - a task that took more hours than its estimate is not found (VH-780)
 * @knownIssue scope - a payment whose milestone was cancelled is not found (VH-796)
 */
const UNKNOWN_CHECKS: GanttRulesHost['checks'] = {
  willSlip: () => [],
  overEstimate: () => [],
  payMilestoneCanceled: () => [],
};

/**
 * The rules GanttApp is given: one object for the page's whole life, so GanttApp carries them onto each plan once.
 *
 * @invariant the same object at every draw: GanttApp carries the rules onto its plan again whenever `rules` is
 *   another object.
 */
export const DOMAIN_RULES: GanttRulesHost = {
  expectedDue: paymentDue,
  weeklyLoad: personWeeks,
  evm: earnedFigures,
  criticalPath: criticalTasks,
  isOverdue: isTaskOverdue,
  checks: {
    ...UNKNOWN_CHECKS,
    ...Object.fromEntries(PROBLEM_RULES.map((rule) => [rule, (plan: GanttDataShape) => problemsOfRule(plan, rule)])),
  },
};
