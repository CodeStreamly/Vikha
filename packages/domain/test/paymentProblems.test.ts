// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems of the payments on Thursday 3 Dec 2026: each kind told once, and each edge where it is none.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { paymentProblems } from '../src/paymentProblems.ts';
import type { GanttItem, GanttPayment, GanttPlan } from '../src/plan.ts';
import { factsOf } from '../src/planFacts.ts';
import type { Problem } from '../src/problem.ts';
import { makeFinance, makePayment, makePlan, makeWork, UNSETTLED } from './plans.ts';

/** The problems of this payment, on a plan of these tasks, kept in a tracker. */
function problemsOfOne(over: Partial<GanttPayment>, items: GanttItem[] = [], plan: Partial<GanttPlan> = {}): Problem[] {
  const kept = { taskUrlBase: 'https://tracker.example/browse/', finance: makeFinance() };
  return paymentProblems(factsOf(makePlan({ payments: [makePayment(over)], ...kept, items, ...plan })));
}

/** The rules those problems are of. */
function rulesOf(problems: readonly Problem[]): string[] {
  return problems.map(({ rule }) => rule);
}

/** Money received on 1 Dec 2026, this much of it. */
function makeReceived(amount: number): Pick<GanttPayment, 'received'> {
  return { received: [{ date: '2026-12-01', amount, rate: 1 }] };
}

/** The task that invoices the payment, due on 1 Dec 2026. */
function makeInvoiceTask(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-7', title: 'Invoice', invoice: true, start: null, due: '2026-12-01', ...over });
}

/** Milestone «Launch» of the payment, due on 10 Nov 2026. */
function makeLaunch(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ key: 'AC-9', type: 'epic', title: 'Launch', start: null, due: '2026-11-10', ...over });
}

test('a payment expected today or later, of no milestone in the plan, has no problem', () => {
  assert.deepEqual([problemsOfOne({ dueByContract: '2026-12-03' }), problemsOfOne({})], [[], []]);
});

/** The problem of 1,000 EUR expected on 1 Dec, two days ago; `over` changes what it tells. */
function makeLate(rule: 'payOverdue' | 'payUnconfirmed' | 'payPartly', over: Partial<Problem['args']> = {}): Problem {
  const money = { n: 2, date: '2026-12-01', amount: 1000, currency: 'EUR', source: null, upTo: null };
  const states = { payOverdue: 'overdue', payUnconfirmed: 'unconfirmed', payPartly: 'partly' };
  const args = { ...money, state: states[rule], came: null, total: null, ...over };
  return { id: `${rule}:P-1`, rule, msg: rule, payment: 'P-1', project: 'site', args };
}

test('#444 AC4: money past its day that nobody said has not come is payUnconfirmed, with its invoice task', () => {
  const past = { dueByContract: '2026-12-01' };
  assert.deepEqual(
    [problemsOfOne(past), problemsOfOne({ ...past, task: 'AC-7' }, [makeInvoiceTask()])],
    [[makeLate('payUnconfirmed')], [{ ...makeLate('payUnconfirmed'), key: 'AC-7' }]],
  );
});

test('money past its day of which a part came is payPartly, told with what came, what is left and the whole', () => {
  const partly = [makeLate('payPartly', { amount: 600, came: 400, total: 1000 })];
  const past = { dueByContract: '2026-12-01', ...makeReceived(400) };
  assert.deepEqual(
    [problemsOfOne(past), problemsOfOne({ ...past, notCome: { date: '2026-12-02', by: 'dana' } })],
    [partly, partly],
  );
});

test('a part that came of money still expected today or later is no problem', () => {
  assert.deepEqual(problemsOfOne({ dueByContract: '2026-12-03', ...makeReceived(400) }), []);
});

test('#444 AC4: it is payOverdue once a person said, on its day or later, that the money has not come', () => {
  const said = (date: string): Problem[] =>
    problemsOfOne({ dueByContract: '2026-12-01', notCome: { date, by: 'dana' } });
  assert.deepEqual(
    [said('2026-11-30'), said('2026-12-01'), said('2026-12-03')],
    [[makeLate('payUnconfirmed')], [makeLate('payOverdue')], [makeLate('payOverdue')]],
  );
});

test('a payment is out until the share that counts as paid has come, in one receipt or several', () => {
  const past = { dueByContract: '2026-12-01' };
  const twice = { received: [...makeReceived(500).received, ...makeReceived(450).received] };
  assert.deepEqual(
    [makeReceived(949), makeReceived(950), twice].map((got) => rulesOf(problemsOfOne({ ...past, ...got }))),
    [['payPartly'], [], []],
  );
});

test('#444 AC10: a payment not confirmed is told though its invoice task is done', () => {
  const payment = { dueByContract: '2026-12-01', task: 'AC-7' };
  const done = makeInvoiceTask({ due: '2026-11-30', status: 'Done', cat: 'done' });
  assert.deepEqual(rulesOf(problemsOfOne(payment, [done])), ['payUnconfirmed']);
});

test('a payment paid needs no invoice task, nor the day of the one it has', () => {
  const paid = makeReceived(1000);
  assert.deepEqual(
    [problemsOfOne(paid, [makeLaunch()]), problemsOfOne({ ...paid, task: 'AC-7' }, [makeInvoiceTask()])],
    [[], []],
  );
});

test('a day forecast from the milestone is no debt; the day of an invoice sent is', () => {
  const task = makeInvoiceTask({ due: null });
  const invoices = [{ id: '7', number: '7', date: '2026-11-10', amount: 1000 }];
  const rules = [
    problemsOfOne({ task: 'AC-7' }, [makeLaunch(), task]),
    problemsOfOne({ task: 'AC-7', invoices }, [makeLaunch(), task]),
    problemsOfOne({ task: 'AC-7' }, [makeLaunch({ due: null }), task]),
  ].map(rulesOf);
  assert.deepEqual(rules, [[], ['payUnconfirmed'], []]);
});

test('AC3: an invoice task due on another day than the money is expected is invoiceDate', () => {
  const args = { due: '2026-12-01', expected: '2026-12-15' };
  const told = { id: 'invoiceDate:P-1', rule: 'invoiceDate', msg: 'invoiceDate', payment: 'P-1' };
  assert.deepEqual(problemsOfOne({ task: 'AC-7' }, [makeInvoiceTask()]), [
    { ...told, project: 'site', args, key: 'AC-7' },
  ]);
});

test('an invoice task due that very day, with no due day, or for money of no known day is no invoiceDate', () => {
  const found = [
    problemsOfOne({ task: 'AC-7' }, [makeInvoiceTask({ due: '2026-12-15' })]),
    problemsOfOne({ task: 'AC-7' }, [makeInvoiceTask({ due: null })]),
    problemsOfOne({ task: 'AC-7' }, [makeLaunch({ due: null }), makeInvoiceTask()]),
  ];
  assert.deepEqual(found, [[], [], []]);
});

test('AC3: a payment of a milestone with no task to invoice it by is noInvoiceTask', () => {
  const told = { id: 'noInvoiceTask:P-1', rule: 'noInvoiceTask', msg: 'noInvoiceTask', payment: 'P-1' };
  assert.deepEqual(problemsOfOne({}, [makeLaunch()]), [{ ...told, project: 'site', args: { ms: 'Launch' } }]);
});

test('a plan of no tracker asks nothing of a task that invoices a payment, and still says what is late', () => {
  const none = { taskUrlBase: '' };
  const past = { dueByContract: '2026-12-01' };
  assert.deepEqual(
    [
      problemsOfOne({ task: 'AC-7' }, [makeInvoiceTask()], none),
      problemsOfOne({}, [makeLaunch()], none),
      problemsOfOne(past, [], none),
    ],
    [[], [], [makeLate('payUnconfirmed')]],
  );
});

test.each(UNSETTLED)('AC2 AC4 AC6: a payment that is no agreed money asks for nothing: %j', (over) => {
  const found = [
    problemsOfOne({ dueByContract: '2026-12-01', ...over }),
    problemsOfOne({ task: 'AC-7', ...over }, [makeInvoiceTask()]),
    problemsOfOne(over, [makeLaunch()]),
  ];
  assert.deepEqual(found, [[], [], []]);
});

test('money that came on a payment in question still asks for its rate', () => {
  const question = { on: 'the board decides', by: 'dana', at: '2026-12-01T10:00' };
  const received = [{ date: '2026-12-01', amount: 100, rate: null }];
  assert.deepEqual(rulesOf(problemsOfOne({ currency: 'USD', received, question })), ['noRate']);
});

test('AC3: money that came in another currency with no rate is noRate, once for each receipt', () => {
  const received = [
    { date: '2026-12-01', amount: 100, rate: null },
    { date: '2026-12-02', amount: 200, rate: 1.1 },
    { date: '2026-12-03', amount: 300 },
  ];
  const told = { rule: 'noRate', msg: 'noRate', payment: 'P-1', project: 'site' };
  assert.deepEqual(problemsOfOne({ currency: 'USD', received }), [
    { id: 'noRate:P-1:2026-12-01', args: { date: '2026-12-01', amount: 100, currency: 'USD', source: null }, ...told },
    { id: 'noRate:P-1:2026-12-03', args: { date: '2026-12-03', amount: 300, currency: 'USD', source: null }, ...told },
  ]);
  assert.deepEqual(problemsOfOne({ received }), []);
});

test('a plan that holds no money, as one without the right to it reads, has no problem of it', () => {
  const finance = makeFinance();
  const past = makePayment({ dueByContract: '2026-12-01' });
  assert.deepEqual(
    [makePlan(), makePlan({ finance }), makePlan({ payments: [past] })].map((plan) => paymentProblems(factsOf(plan))),
    [[], [], []],
  );
});
