// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The domain's rules GanttApp is given, from the shared domain in the design system's shapes: a payment's expected day
 * `{day, basis, from}` and a person's weeks, each the answer the bundle's own `GanttPay.expectedDue` and
 * `GanttRules.weeklyLoad` give on the same plan (each expected value below is the bundle's answer, read from it once by
 * hand); a milestone's critical path and whether a task is overdue; and the plan's problems, which are the server's list, never one found on the page.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROBLEM_RULES } from '@vikha/domain';
import type { GanttDataShape, GanttItem, WeekLoad } from '../../../../design-system/index.d.ts';
import { earnedFigures } from '../../../src/application/earnedFigures.ts';
import {
  criticalTasks,
  DOMAIN_RULES,
  isTaskOverdue,
  paymentDue,
  personWeeks,
  problemsOfRule,
} from '../../../src/application/rules.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { makePayment, plan } from '../../fixtures.ts';
import { makeInvoice } from '../../invoices.ts';
import { makeCheckOptions, makeWarning } from '../../problems.ts';
import { makeLink } from '../../taskLinks.ts';

/** A plan whose one item is Acme's launch milestone, due 11 Dec 2026 unless `over` says. */
function planWith(over: Partial<GanttItem> = {}): ReturnType<typeof prepare> {
  const items = plan(['ACME-1']).items.map((item) => ({ ...item, type: 'epic' as const, due: '2026-12-11', ...over }));
  return prepare({ ...plan(), items });
}

void test('GanttApp is given every rule its seam takes, a check of every rule the server finds problems by, and those of the rest that find none', () => {
  const { checks = {}, ...rules } = DOMAIN_RULES;
  assert.deepEqual(rules, {
    ...{ expectedDue: paymentDue, weeklyLoad: personWeeks, evm: earnedFigures },
    ...{ criticalPath: criticalTasks, isOverdue: isTaskOverdue },
  });
  assert.deepEqual(Object.keys(checks), ['willSlip', 'overEstimate', 'payMilestoneCanceled', ...PROBLEM_RULES]);
});

void test('a payment of no milestone, or of a key the plan lacks, is expected by contract, counted from no day', () => {
  const payment = makePayment();
  const byContract = { day: payment.dueByContract, basis: 'contract', from: null };
  assert.deepEqual(paymentDue(planWith(), payment), byContract);
  assert.deepEqual(paymentDue(planWith(), { ...payment, epic: 'LUMEN-9' }), byContract);
});

void test('a prepayment of a milestone is expected by contract, whatever its milestone and invoices', () => {
  const payment = makePayment({
    epic: 'ACME-1',
    trigger: 'before',
    invoices: [makeInvoice({ date: '2026-12-01' })],
  });
  assert.deepEqual(paymentDue(planWith(), payment), { day: payment.dueByContract, basis: 'contract', from: null });
});

void test('a payment on acceptance with no invoice is forecast from its milestone’s due day plus its terms', () => {
  assert.deepEqual(paymentDue(planWith(), makePayment({ epic: 'ACME-1' })), {
    day: '2026-12-21',
    basis: 'forecast',
    from: '2026-12-11',
  });
});

void test('terms of 0 days: the expected day is the day counted from', () => {
  assert.deepEqual(paymentDue(planWith(), makePayment({ epic: 'ACME-1', trigger: 'after', termsDays: 0 })), {
    day: '2026-12-11',
    basis: 'forecast',
    from: '2026-12-11',
  });
});

void test('#487: a payment that names no days to pay is expected on no day, and says the day it would be counted from', () => {
  assert.deepEqual(paymentDue(planWith(), makePayment({ epic: 'ACME-1', termsDays: null })), {
    day: null,
    basis: 'forecast',
    from: '2026-12-11',
  });
});

void test('an invoiced payment is counted from its first invoice, whichever order the invoices come in', () => {
  const invoices = [makeInvoice({ id: '8', number: '8', date: '2026-12-05' }), makeInvoice({ date: '2026-12-02' })];
  assert.deepEqual(paymentDue(planWith(), makePayment({ epic: 'ACME-1', invoices })), {
    day: '2026-12-12',
    basis: 'invoice',
    from: '2026-12-02',
  });
});

void test('a milestone done is forecast from the day it closed; one done without that day from its due day', () => {
  const payment = makePayment({ epic: 'ACME-1' });
  const closed = planWith({ cat: 'done', status: 'Done', closed: '2026-12-04' });
  const unclosed = planWith({ cat: 'done', status: 'Done', closed: null });
  assert.deepEqual(
    [paymentDue(closed, payment), paymentDue(unclosed, payment)],
    [
      { day: '2026-12-14', basis: 'forecast', from: '2026-12-04' },
      { day: '2026-12-21', basis: 'forecast', from: '2026-12-11' },
    ],
  );
});

void test('a milestone with no due day gives no expected day and nothing to count from', () => {
  assert.deepEqual(paymentDue(planWith({ due: null }), makePayment({ epic: 'ACME-1' })), {
    day: null,
    basis: 'forecast',
    from: null,
  });
});

/** The Mondays 23 and 30 Nov and 7 Dec 2026, as day numbers: the week before the plan's, its own and the next. */
const MONDAYS = [20780, 20787, 20794];

/**
 * A plan of Thursday 3 Dec 2026 where Dana, 40 hours a week, has 50 hours of work in the week of 7 Dec, a day off and
 * 2 hours away in it, and hours logged on two tasks in the week of 23 Nov; Omar has no work.
 */
function makeStaffedPlan(): GanttDataShape {
  const work = { assignee: 'dana', start: '2026-12-07', due: '2026-12-11', estimate: 50 };
  const people = ['dana', 'omar'].map((id) => ({ id, name: id, short: id, norm: 40 }));
  const timeOff = [
    { person: 'dana', from: '2026-12-09', to: '2026-12-09', note: 'Holiday' },
    { person: 'dana', from: '2026-12-10', to: '2026-12-10', note: 'Doctor', hours: 2 },
  ];
  const worklogs = [
    { person: 'dana', date: '2026-11-24', hours: 5, key: 'ACME-2' },
    { person: 'dana', date: '2026-11-25', hours: 31, key: 'ACME-1' },
  ];
  const items = plan(['ACME-1']).items.map((item) => ({ ...item, ...work }));
  return prepare({ ...plan(), today: '2026-12-03', items, people, timeOff, worklogs });
}

/** The plan's own week, 30 Nov 2026, of a person of 40 hours with nothing planned or logged. */
function makeWeek(over: Partial<WeekLoad> = {}): WeekLoad {
  return {
    ...{ monday: 20787, planned: 0, logged: 0, past: false, current: true, items: [], norm: 40 },
    ...{ offDays: 0, offHours: 0, util: 0, tone: 'under', over: false, digits: 0 },
    ...over,
  };
}

void test('a person’s weeks are the design system’s: an ended one by its logged hours, this one, and the next by the plan', () => {
  const [before, own, next] = personWeeks(makeStaffedPlan(), 'dana', MONDAYS);
  const items = [
    { key: 'ACME-1', hours: 31 },
    { key: 'ACME-2', hours: 5 },
  ];
  const ended = makeWeek({ monday: 20780, past: true, current: false, logged: 36, items, util: 90, tone: 'ok' });
  const away = { norm: 30, offDays: 1, offHours: 2 };
  const ahead = makeWeek({ monday: 20794, current: false, planned: 50, ...away, util: 167, tone: 'over', over: true });
  assert.deepEqual([before, own, next], [ended, makeWeek(), ahead]);
});

void test('the limits GanttApp gives move a week’s tone; without them, or with one alone, the rest are the defaults', () => {
  const tones = (limits?: { loadUnder?: number; loadOver?: number }): unknown[] =>
    personWeeks(makeStaffedPlan(), 'dana', MONDAYS, limits).map(({ tone }) => tone);
  assert.deepEqual(
    [tones(), tones({ loadUnder: 95 }), tones({ loadOver: 170 }), tones({ loadUnder: 0, loadOver: 166 })],
    [
      ['ok', 'under', 'over'],
      ['under', 'under', 'over'],
      ['ok', 'under', 'ok'],
      ['ok', 'ok', 'over'],
    ],
  );
});

void test('the hours a month GanttApp puts on a person from Settings are their norm', () => {
  const staffed = makeStaffedPlan();
  const people = staffed.people.map((person) => ({ ...person, hoursMonth: 105 }));
  const norms = personWeeks({ ...staffed, people }, 'dana', MONDAYS).map(({ norm }) => norm);
  assert.deepEqual(norms, [25, 23.3, 16.3]);
});

void test('time off with no last day takes nothing from a week, and leaves the days off that have one', () => {
  const staffed = makeStaffedPlan();
  const open = { person: 'dana', from: '2026-12-01', to: null, note: 'Sick' };
  const timeOff = [...staffed.timeOff, open];
  assert.deepEqual(personWeeks({ ...staffed, timeOff }, 'dana', MONDAYS), personWeeks(staffed, 'dana', MONDAYS));
});

/** The plan as GanttApp draws one over another: each field is read from the plan under it, and none is its own. */
function makeDrawnOver(under: GanttDataShape): GanttDataShape {
  return new Proxy(under, { ownKeys: () => [], getOwnPropertyDescriptor: () => undefined });
}

void test('every rule reads a plan GanttApp drew over another as it reads the plan under it', () => {
  const answersOn = (drawn: GanttDataShape): unknown[] => [
    personWeeks(drawn, 'dana', MONDAYS).map(({ logged, planned, offDays }) => [logged, planned, offDays]),
    earnedFigures(drawn, { project: 'acme' })?.bac,
    criticalTasks(drawn, 'ACME-1').size,
    drawn.items.map((item) => isTaskOverdue(drawn, item)),
    problemsOfRule(drawn, 'overdue').length,
  ];
  const under = { ...makeStaffedPlan(), problems: [makeWarning()] };
  const answers = answersOn(under);
  assert.deepEqual(answersOn(makeDrawnOver(under)), answers);
  assert.deepEqual(answers[0], [
    [36, 0, 0],
    [0, 0, 0],
    [0, 50, 1],
  ]);
});

void test('a person the plan does not hold has no weeks', () => {
  assert.deepEqual(personWeeks(makeStaffedPlan(), 'ivo', MONDAYS), []);
});

void test('a problem is a task of p1 past its due day of 1 Dec 2026, fresh on every call', () => {
  const { args, ...about } = makeWarning();
  assert.deepEqual(
    [about, args, makeWarning() === makeWarning(), makeWarning({ rule: 'dayOff' }).rule],
    [
      { id: 'overdue:DEMO-1', rule: 'overdue', msg: 'overdue', key: 'DEMO-1', project: 'p1' },
      { due: '2026-12-01', status: 'To Do' },
      false,
      'dayOff',
    ],
  );
});

void test('a check’s limits are the design system’s defaults, fresh on every call, an override changing its own alone', () => {
  assert.deepEqual(makeCheckOptions({ lateDays: 5 }), {
    ...{ blockedLimit: 3, hoursMissing: 50, lateDays: 5, horizonWeeks: 6 },
    ...{ loadUnder: 70, loadOver: 100, reviewHours: 1, soonDays: 14 },
  });
  assert.notEqual(makeCheckOptions(), makeCheckOptions());
});

void test('AC2: a rule’s problems are those the server sent of it, in their order; none where it sent none', () => {
  const [late, later] = [makeWarning(), makeWarning({ id: 'overdue:DEMO-2', key: 'DEMO-2' })];
  const sent = { ...prepare(plan()), problems: [late, makeWarning({ rule: 'dayOff' }), later] };
  assert.deepEqual(
    [problemsOfRule(sent, 'overdue'), problemsOfRule(sent, 'noRate'), problemsOfRule(prepare(plan()), 'overdue')],
    [[late, later], [], []],
  );
  assert.deepEqual(DOMAIN_RULES.checks?.overdue?.(sent, makeCheckOptions()), [late, later]);
});

void test('AC4: the critical path of a milestone is the shared domain’s, over the tasks that begin after the end of others', () => {
  const days = { epic: 'ACME-9', start: '2026-12-01' };
  const [first, second, third] = plan(['ACME-1', 'ACME-2', 'ACME-3']).items;
  assert.ok(first && second && third);
  const items = [
    { ...first, ...days, due: '2026-12-04' },
    { ...second, ...days, due: '2026-12-11' },
    { ...third, ...days, due: '2026-12-10' },
  ];
  const links = [
    makeLink({ from: 'ACME-2', to: 'ACME-1' }),
    makeLink({ id: 'link-2', kind: 'related', from: 'ACME-2', to: 'ACME-3' }),
  ];
  const drawn = prepare({ ...plan(), items, links });
  assert.deepEqual(
    [criticalTasks(drawn, 'ACME-9'), criticalTasks(drawn, 'ACME-8')],
    [new Set(['ACME-2', 'ACME-1']), new Set()],
  );
  assert.deepEqual(criticalTasks(prepare({ ...plan(), items }), 'ACME-9'), new Set(['ACME-2']));
});

void test('AC5: a task is overdue on the day of the plan the page draws', () => {
  const drawn = planWith({ due: '2026-12-02' });
  const [item] = drawn.items;
  assert.ok(item);
  assert.deepEqual([isTaskOverdue(drawn, item), isTaskOverdue({ ...drawn, today: '2026-12-02' }, item)], [true, false]);
});

void test('AC5: a task with no day of its own is overdue once the day of its milestone has passed', () => {
  const [milestone, task] = plan(['ACME-1', 'ACME-2']).items;
  assert.ok(milestone && task);
  const items = [
    { ...milestone, type: 'epic' as const, due: '2026-12-02' },
    { ...task, epic: 'ACME-1' },
  ];
  const drawn = prepare({ ...plan(), items });
  const item = drawn.byKey['ACME-2'];
  assert.ok(item);
  assert.deepEqual(
    ['2026-12-02', '2026-12-03'].map((today) => isTaskOverdue({ ...drawn, today }, item)),
    [false, true],
  );
});
