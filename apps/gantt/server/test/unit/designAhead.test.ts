// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every difference named as the design system's being ahead is still there: one that is gone fails here, and its line in
 * `test/designAhead.ts` is taken away with the card that closed it.
 *
 * @remarks
 * One plan of 3 Dec 2026 meets them all. Dana has a late task, one over its estimate and one in the week they are away;
 * a payment stands on a milestone with no day, another on a cancelled one, and the third has an invoice's task.
 */
import assert from 'node:assert/strict';
import { expectedDue, loadOf, loadRulesOf, problemSettingsOf, problemsOf } from '@vikha/domain';
import { test } from 'vitest';
import { designed } from '../design.ts';
import { CHECKS_AHEAD, DAYS_AHEAD, designedIn, FIELDS_AHEAD, LOAD_AHEAD, WEEK_AHEAD } from '../designAhead.ts';
import { makeDayAway, makeEmptyPlan, makeMilestone, makePeopleAway, makePlanPayment } from '../planning.ts';

/** Work of Dana's between two days, with the hours it is estimated at. */
function makeWork(key: string, [start, due]: readonly [string, string], estimate: number) {
  return { type: 'task', cat: 'todo', status: 'To Do', assignee: 'dana', key, start, due, estimate } as const;
}

const plan = makeEmptyPlan({
  ...makePeopleAway(['dana']),
  today: '2026-12-03',
  taskUrlBase: 'https://tracker.example/browse/',
  items: [
    makeMilestone(makeWork('K-1', ['2026-11-23', '2026-11-27'], 10)),
    makeMilestone({ ...makeWork('K-2', ['2026-12-01', '2026-12-04'], 5), spent: 8 }),
    makeMilestone(makeWork('K-3', ['2026-12-07', '2026-12-11'], 30)),
    makeMilestone({ key: 'K-4', due: null }),
    makeMilestone({ key: 'K-5', due: '2026-12-20', status: 'Canceled' }),
    makeMilestone({ type: 'task', cat: 'todo', key: 'K-6', due: '2026-12-18', invoice: true }),
  ],
  timeOff: [makeDayAway({ person: 'dana', from: '2026-12-07', to: '2026-12-11' })],
  finance: { reporting: 'EUR', rates: {}, paidShare: 0.95 },
  payments: [
    makePlanPayment({ id: 'P-1', epic: 'K-4', dueByContract: '2026-12-10', termsDays: 5 }),
    makePlanPayment({ id: 'P-2', epic: 'K-5', dueByContract: '2026-12-10', termsDays: 5 }),
    makePlanPayment({ id: 'P-3', task: 'K-6', dueByContract: '2026-12-10', termsDays: 5 }),
  ],
});

/** What each side finds of a rule in the plan, the design system's first. */
function foundOf(rule: string): readonly (object | undefined)[] {
  const sides = [designedIn(plan, {}).problems, problemsOf(plan, problemSettingsOf({}))];
  return sides.map((problems) => problems.find((problem) => problem.rule === rule));
}

test('each check Vikha is said not to make is one the design system alone finds something by', () => {
  assert.deepEqual(
    CHECKS_AHEAD.map(({ rule }) => [rule, ...foundOf(rule).map((problem) => problem !== undefined)]),
    CHECKS_AHEAD.map(({ rule }) => [rule, true, false]),
  );
});

test('each field said to be ahead is one the design system alone says so', () => {
  const said = FIELDS_AHEAD.map(({ rule, field }) =>
    foundOf(rule).map((one) => Object.entries(one ?? {}).find(([name]) => name === field)),
  );
  const keeps = { left: 10, before: { hours: 0, tasks: 0 }, ready: '2026-12-04' };
  assert.deepEqual(said, [
    [['keeps', keeps], undefined],
    [
      ['msg', 'invoiceDateAgreed'],
      ['msg', 'invoiceDate'],
    ],
  ]);
});

test('the hours left of a late task are in this week of the design system alone, beside the work nobody said the rest of', () => {
  const script = `const data = { ...input, byKey: Object.fromEntries(input.items.map((i) => [i.key, i])) }, D = NS.GanttDates;
    const [week] = NS.GanttRules.weeklyLoad(data, 'dana', [D.mondayOf(D.dayNum(data.today))]), [dana] = data.people;
    return [(${LOAD_AHEAD.isOf})(data, dana), week.planned, week.${WEEK_AHEAD.field}];`;
  const ours = plan.people.map((person) => loadOf(plan, loadRulesOf({}))(person)('2026-11-30').planned);
  assert.deepEqual([designed(script, plan), ours], [[true, 10, 1], [0]]);
});

test('the payments of a milestone with no day and of a cancelled one are expected on other days in the design system', () => {
  const script = `const data = { ...input, byKey: Object.fromEntries(input.items.map((i) => [i.key, i])) };
    return data.payments.map((p) => [NS.GanttPay.expectedDue(data, p).day,
      [${DAYS_AHEAD.map(({ isOf }) => isOf).join(', ')}].map((isOf) => isOf(data.byKey[p.epic] || { due: p.dueByContract }, p))]);`;
  assert.deepEqual(designed(script, plan), [
    ['2026-12-10', [true, false]],
    [null, [false, true]],
    ['2026-12-10', [false, false]],
  ]);
  const ours = (plan.payments ?? []).map((payment) => expectedDue(plan.items, payment).day);
  assert.deepEqual(ours, [null, '2026-12-25', '2026-12-10']);
});
