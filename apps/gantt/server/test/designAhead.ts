// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the design system is ahead of Vikha: each difference by the card that closes it, and the problems of a plan
 * compared but for those differences alone.
 *
 * @remarks
 * A difference is as narrow as the rule it comes from: the check, the field, the person or the payment it touches. All
 * the rest is compared whole. `unit/designAhead.test.ts` fails on a line no longer needed, so the line goes with its card.
 */
import type { GanttPlan, Settings } from '@vikha/domain';
import { z } from 'zod';
import { crossed, designed, listedProblems } from './design.ts';

/** The checks Vikha does not make: the design system is asked with each switched off, as a workspace would switch it. */
export const CHECKS_AHEAD = [
  { card: 'VH-777', rule: 'willSlip' },
  { card: 'VH-780', rule: 'overEstimate' },
  { card: 'VH-796', rule: 'payMilestoneCanceled' },
] as const;

/** What the design system says in a problem of this rule and Vikha does not yet. */
export const FIELDS_AHEAD = [
  { card: 'VH-793', rule: 'overdue', field: 'keeps' },
  { card: 'VH-762', rule: 'invoiceDate', field: 'msg' },
] as const;

/** What the design system says of a person's week and Vikha does not: tasks over their estimate nobody said the rest of. */
export const WEEK_AHEAD = { card: 'VH-780', field: 'unsaid' } as const;

/**
 * Whose weeks the design system counts otherwise: it lays the hours left over the days left, Vikha over all the days.
 *
 * @remarks
 * `isOf` is a function of the plan and the person, in the bundle's own words: somebody whose work has begun, had hours
 * spent on it or leaves them no day they are there for, or who logged hours in this week.
 */
export const LOAD_AHEAD = {
  card: 'VH-761',
  isOf: `(data, person) => {
    const D = NS.GanttDates, R = NS.GanttRules, today = D.dayNum(data.today), off = R.offDays(data, person.id);
    const isFree = ({ start, due }) => {
      for (let n = D.dayNum(start); n <= D.dayNum(due); n++) if (NS.GanttWeek.works(person, n) && !off.has(n)) return true;
      return false;
    };
    return data.worklogs.some((log) => log.person === person.id && D.mondayOf(D.dayNum(log.date)) === D.mondayOf(today)) ||
      data.items.some((item) => {
        const place = NS.GanttLoad.isWork(item) && item.assignee === person.id && item.estimate ? R.placeOf(data, item) : null;
        return !!place && (D.dayNum(place.start) < today || item.spent > 0 || !isFree(place));
      });
  }`,
} as const;

/** The payments of a milestone whose expected day the design system finds otherwise, none of them invoiced. */
export const DAYS_AHEAD = [
  {
    card: 'VH-762',
    isOf: `(milestone, payment) =>
      payment.trigger !== 'before' && !milestone.due && !(milestone.cat === 'done' && milestone.closed)`,
  },
  { card: 'VH-796', isOf: "(milestone) => milestone.status === 'Canceled'" },
] as const;

/** Whether a payment of the plan is one of those (`isDayAhead`), and whether a person's weeks are (`isLoadAhead`). */
export const AHEAD = `const isLoadAhead = ${LOAD_AHEAD.isOf};
  const isDayAhead = (data, payment) => {
    const milestone = payment.invoices.length ? null : data.byKey[payment.epic];
    return !!milestone && [${DAYS_AHEAD.map(({ isOf }) => isOf).join(', ')}].some((isOf) => isOf(milestone, payment));
  };`;

/** Problems as they cross JSON. */
const TOLD = z.array(z.record(z.string(), z.unknown()));

/** What the design system finds in a plan: its problems, and the people and the payments it counts otherwise. */
const FOUND = z.object({ problems: TOLD, people: z.array(z.unknown()), payments: z.array(z.unknown()) });

/** One problem as it crosses JSON. */
type Told = z.infer<typeof TOLD>[number];

/**
 * What the design system's rules find in this plan, under these settings.
 *
 * @remarks
 * The page hands the address of a task over as `jiraBase`. GanttApp gives the rules the plan with what Settings puts on
 * it: how each project is run and a person's hours a month.
 */
const FIND = `${AHEAD} const s = NS.GanttSettings.clamp(input.settings), V = NS.GanttView;
  const byKey = Object.fromEntries(input.plan.items.map((i) => [i.key, i]));
  const off = input.off.map((rule) => ({ rule, project: null, on: false, by: null, at: input.plan.asOf, comment: '' }));
  const whole = Object.assign({}, input.plan, { jiraBase: input.plan.taskUrlBase, byKey, checks: (input.plan.checks || []).concat(off) });
  const data = V.withSettings(whole, s);
  return { people: data.people.filter((p) => isLoadAhead(data, p)).map((p) => p.id),
    payments: (data.payments || []).filter((p) => isDayAhead(data, p)).map((p) => p.id),
    problems: V.onlyVisible(V.visiblePlan(data, s), NS.GanttDomain.warnings(data, s)).filter((w) => !input.off.includes(w.rule)) };`;

/** What the design system finds in this plan under these settings, these of its checks switched off. */
export function designedIn(plan: GanttPlan, settings: Settings, off: readonly string[] = []): z.infer<typeof FOUND> {
  return FOUND.parse(designed(FIND, { plan, settings, off }));
}

/** The problem without the field of its rule that one side alone says. */
function withoutAhead(problem: Told): Told {
  const ahead = FIELDS_AHEAD.filter(({ rule }) => rule === problem['rule']).map(({ field }): string => field);
  return Object.fromEntries(Object.entries(problem).filter(([name]) => !ahead.includes(name)));
}

/** The problems compared: none of a person's week or of a payment the design system counts otherwise. */
function compared(problems: readonly Told[], { people, payments }: z.infer<typeof FOUND>): string[] {
  const isAhead = ({ rule, person, payment }: Told): boolean =>
    (rule === 'overNorm' && people.includes(person)) || payments.includes(payment);
  return listedProblems(problems.filter((problem) => !isAhead(problem)).map(withoutAhead));
}

/** The problems found in this plan under these settings beside those the design system finds, but for where it is ahead. */
export function besideDesigned(
  plan: GanttPlan,
  settings: Settings,
  found: readonly object[],
): Readonly<Record<'ours' | 'designed', string[]>> {
  const off = CHECKS_AHEAD.map(({ rule }) => rule);
  const theirs = designedIn(plan, settings, off);
  return { ours: compared(TOLD.parse(crossed(found)), theirs), designed: compared(theirs.problems, theirs) };
}
