// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The domain's rules GanttApp is given (its `rules`), computed by the shared domain, so the page shows what the server
 * tells an agent.
 *
 * @remarks
 * A payment's expected day is the shared domain's `expectedDue`, in the design system's shape: its `from` is the day
 * the terms are counted from, the expected day less the payment's terms, and none by contract or with no day. The
 * bundle's payment checks (`payOverdue`, `invoiceDate` and the rest) read that day through the seam, so they count by
 * it too. A person's weeks are the shared domain's `loadOf` and the problem «over the weekly norm» its `overCapacity`,
 * both by the limits GanttApp gives (else the defaults) and the hours a month it puts on a person from Settings.
 *
 * @invariant a plan the server sends holds no agents' deliveries and no code reviews: the design system's own load adds
 *   the hours those ask of a person, the shared domain's does not, so it learns them before the plan carries any.
 */
import { addDays, dayNumber, expectedDue, isoDay, loadOf, loadRulesOf, overCapacity } from '@vikha/domain';
import type { LoadRules, WeekLoad as DomainWeek } from '@vikha/domain';
import type {
  DayNum,
  ExpectedDue,
  GanttCheckOptions,
  GanttDataShape,
  GanttPayment,
  GanttRulesHost,
  GanttWarning,
  WeekLoad,
} from '../../../design-system/index.d.ts';

/** The limits GanttApp hands a load rule: each left out is the default. */
type LoadLimits = Partial<Pick<GanttCheckOptions, 'loadUnder' | 'loadOver' | 'horizonWeeks'>>;

/** A payment's expected day, its basis and the day its terms run from, by the shared domain's rule. */
export function paymentDue(plan: GanttDataShape, payment: GanttPayment): ExpectedDue {
  const { day, basis } = expectedDue(plan.items, payment);
  const from = basis === 'contract' || day === null ? null : addDays(day, -payment.termsDays);
  return { day, basis, from };
}

/** The people switched off in Settings, which GanttApp puts on the plan it draws though its type does not say so. */
function switchedOff(plan: GanttDataShape): string[] {
  const kept: unknown = 'hiddenPeople' in plan ? plan.hiddenPeople : [];
  const hidden: unknown[] = Array.isArray(kept) ? kept : [];
  return hidden.filter((id) => typeof id === 'string');
}

/** The load's rules on this plan: these limits, the hours a month its people carry, and who is switched off. */
function rulesOn(plan: GanttDataShape, limits: LoadLimits): LoadRules {
  const hours = plan.people.flatMap(({ id, hoursMonth }) =>
    hoursMonth === undefined ? [] : [[id, hoursMonth] as const],
  );
  return { ...loadRulesOf({ ...limits }), hoursMonth: new Map(hours), hiddenPeople: switchedOff(plan) };
}

/** A week of the shared domain in the design system's shape. */
function drawnWeek({ monday, time, loggedOn, hours: _hours, share, ...same }: DomainWeek): WeekLoad {
  const read = { past: time === 'past', current: time === 'current', util: share, over: same.tone === 'over' };
  return { ...same, ...read, monday: dayNumber(monday), items: [...loggedOn] };
}

/**
 * A person's weeks from these Mondays against their norm, by the shared domain's rule; none for one not in the plan.
 *
 * @remarks
 * GanttApp calls it with four arguments, one more than a function here takes: the last two are read as a rest.
 */
export function personWeeks(
  plan: GanttDataShape,
  id: string,
  ...[mondays, limits = {}]: [mondays: DayNum[], limits?: LoadLimits]
): WeekLoad[] {
  const load = loadOf(plan, rulesOn(plan, limits));
  const people = plan.people.filter((person) => person.id === id);
  return people.flatMap((person) => mondays.map(isoDay).map(load(person)).map(drawnWeek));
}

/**
 * The problems «over the weekly norm»: a row for each person and week over capacity, by the shared domain's rule.
 *
 * @knownIssue design - GanttApp hands this check a plan without the hours a month from Settings, so it counts by the
 *   weekly norm while People counts by those hours (#403)
 */
export function overNorm(plan: GanttDataShape, limits: LoadLimits): GanttWarning[] {
  return overCapacity(plan, rulesOn(plan, limits)).map(({ person, week, hours, norm }) => {
    const monday = dayNumber(week);
    const id = `overNorm:${person}:${String(monday)}`;
    return { id, rule: 'overNorm', msg: 'overNorm', person, monday, args: { planned: hours, week, norm } };
  });
}

/**
 * The rules GanttApp is given: one object for the page's whole life, so GanttApp carries them onto each plan once.
 *
 * @invariant the same object at every draw: GanttApp carries the rules onto its plan again whenever `rules` is
 *   another object.
 */
export const DOMAIN_RULES: GanttRulesHost = {
  expectedDue: paymentDue,
  weeklyLoad: personWeeks,
  checks: { overNorm },
};
