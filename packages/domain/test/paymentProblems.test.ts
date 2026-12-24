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
import { makeFinance, makePayment, makePlan, makeWork } from './plans.ts';

/** The problems of this payment, on a plan of these tasks. */
function problemsOfOne(over: Partial<GanttPayment>, items: GanttItem[] = [], plan: Partial<GanttPlan> = {}): Problem[] {
  return paymentProblems(factsOf(makePlan({ payments: [makePayment(over)], finance: makeFinance(), items, ...plan })));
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

test('AC3: money expected before today and not received is payOverdue, told with the days and its invoice task', () => {
  const told = { id: 'payOverdue:P-1', rule: 'payOverdue', msg: 'payOverdue', payment: 'P-1' };
  const late = { ...told, project: 'site', args: { n: 2, date: '2026-12-01' } };
  const past = { dueByContract: '2026-12-01' };
  assert.deepEqual(
    [problemsOfOne(past), problemsOfOne({ ...past, task: 'AC-7' }, [makeInvoiceTask()])],
    [[late], [{ ...late, key: 'AC-7' }]],
  );
});

test('a payment is overdue until the share that counts as paid has come, in one receipt or several', () => {
  const past = { dueByContract: '2026-12-01' };
  const twice = { received: [...makeReceived(500).received, ...makeReceived(450).received] };
  assert.deepEqual(
    [makeReceived(949), makeReceived(950), twice].map((got) => rulesOf(problemsOfOne({ ...past, ...got }))),
    [['payOverdue'], [], []],
  );
});

test('a payment whose invoice task is done is not overdue', () => {
  const payment = { dueByContract: '2026-12-01', task: 'AC-7' };
  assert.deepEqual(problemsOfOne(payment, [makeInvoiceTask({ status: 'Done', cat: 'done' })]), []);
});

test('a day forecast from the milestone is no debt; the day of an invoice sent is', () => {
  const task = makeInvoiceTask({ due: null });
  const invoices = [{ number: '7', date: '2026-11-10', amount: 1000 }];
  const rules = [
    problemsOfOne({ task: 'AC-7' }, [makeLaunch(), task]),
    problemsOfOne({ task: 'AC-7', invoices }, [makeLaunch(), task]),
    problemsOfOne({ task: 'AC-7' }, [makeLaunch({ due: null }), task]),
  ].map(rulesOf);
  assert.deepEqual(rules, [[], ['payOverdue'], []]);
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

test('AC3: money that came in another currency with no rate is noRate, once for each receipt', () => {
  const received = [
    { date: '2026-12-01', amount: 100, rate: null },
    { date: '2026-12-02', amount: 200, rate: 1.1 },
    { date: '2026-12-03', amount: 300 },
  ];
  const told = { rule: 'noRate', msg: 'noRate', payment: 'P-1', project: 'site' };
  assert.deepEqual(problemsOfOne({ currency: 'USD', received }), [
    { id: 'noRate:P-1:2026-12-01', args: { date: '2026-12-01', amount: 100, currency: 'USD' }, ...told },
    { id: 'noRate:P-1:2026-12-03', args: { date: '2026-12-03', amount: 300, currency: 'USD' }, ...told },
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
