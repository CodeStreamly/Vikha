// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment's expected day, as the design system's `GanttPay.info` counts it: a prepayment and a payment of no
 * milestone by contract; a payment on acceptance from its first invoice plus its terms, else forecast from its
 * milestone's due day, or the day it closed once done, plus its terms.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { expectedDue, isPaid, lateSince } from '../src/paymentDue.ts';
import type { GanttInvoice, GanttPayment } from '../src/plan.ts';
import { isExpected } from '../src/unsettled.ts';
import { makeFinance, makePayment, makePlan, makeTakenOut, makeWork, UNSETTLED } from './plans.ts';

/** The payment's milestone, due 11 Dec 2026, open. */
const milestone = (): ReturnType<typeof makeWork> => makeWork({ key: 'AC-9', type: 'epic' });

test('a prepayment, and a payment of no milestone or of one not in the plan, are expected by contract', () => {
  const byContract = { day: '2026-12-15', basis: 'contract' };
  assert.deepEqual(expectedDue([milestone()], makePayment({ trigger: 'before' })), byContract);
  assert.deepEqual(expectedDue([milestone()], makePayment({ epic: null })), byContract);
  assert.deepEqual(expectedDue([makeWork()], makePayment()), byContract);
});

test('a payment on acceptance is forecast from its milestone’s due day plus its terms', () => {
  assert.deepEqual(expectedDue([milestone()], makePayment()), { day: '2026-12-21', basis: 'forecast' });
  assert.deepEqual(expectedDue([milestone()], makePayment({ trigger: 'after', termsDays: 0 })), {
    day: '2026-12-11',
    basis: 'forecast',
  });
});

test('a milestone done is counted from the day it closed; one with no day gives none', () => {
  const done = makeWork({ key: 'AC-9', type: 'epic', cat: 'done', closed: '2026-12-04' });
  assert.deepEqual(expectedDue([done], makePayment()), { day: '2026-12-14', basis: 'forecast' });
  assert.deepEqual(expectedDue([{ ...done, closed: null }], makePayment()), { day: '2026-12-21', basis: 'forecast' });
  assert.deepEqual(expectedDue([{ ...milestone(), closed: '2026-12-04' }], makePayment()), {
    day: '2026-12-21',
    basis: 'forecast',
  });
  assert.deepEqual(expectedDue([{ ...milestone(), due: null }], makePayment()), { day: null, basis: 'forecast' });
});

test('once invoiced, a payment on acceptance is expected its terms after its first invoice', () => {
  const invoice = (date: string): GanttInvoice => ({ id: date, number: date, date, amount: 500 });
  const payment = makePayment({ invoices: [invoice('2026-12-09'), invoice('2026-12-02'), invoice('2026-12-05')] });
  assert.deepEqual(expectedDue([milestone()], payment), { day: '2026-12-12', basis: 'invoice' });
});

test('money is late since its day once that passed and it is still out; paid, due today or forecast it is not', () => {
  const plan = makePlan({
    finance: makeFinance(),
    items: [makeWork({ key: 'AC-9', type: 'epic', due: '2026-11-01' })],
  });
  const late = { epic: null, dueByContract: '2026-12-02' };
  const got = (amount: number): Pick<GanttPayment, 'received'> => ({
    received: [{ date: '2026-12-01', amount, rate: 1 }],
  });
  const cases = [
    late,
    { ...late, dueByContract: '2026-12-03' },
    { ...late, ...got(1000) },
    { ...late, ...got(950) },
    { ...late, ...got(949) },
    {},
    { ...late, dueByContract: null },
  ];
  assert.deepEqual(
    cases.map((over) => lateSince(plan, makePayment(over))),
    ['2026-12-02', null, null, null, '2026-12-02', null, null],
  );
});

test('AC2 AC4 AC6: money with no amount, in question or taken out is never late, whatever its day', () => {
  const plan = makePlan({ finance: makeFinance() });
  const past = { epic: null, dueByContract: '2026-12-02' };
  assert.deepEqual(
    [{}, ...UNSETTLED].map((over) => lateSince(plan, makePayment({ ...past, ...over }))),
    ['2026-12-02', null, null, null, null],
  );
});

test('AC2 AC4 AC6: a payment is money to expect while it has its amount, is in no question and is not taken out', () => {
  const settled = { amountWhy: null, awaitedSince: null, question: null, out: null };
  assert.deepEqual(
    [{}, settled, ...UNSETTLED].map((over) => isExpected(makePayment(over))),
    [true, true, false, false, false, false],
  );
});

test('AC2: a payment with no amount is never paid, whatever came', () => {
  const received = [{ date: '2026-12-01', amount: 1000, rate: 1 }];
  assert.deepEqual(
    [{ received }, { received, amount: null }].map((over) => isPaid(makePayment(over), makeFinance())),
    [true, false],
  );
});

test('a payment taken out still has the day it is expected', () => {
  assert.equal(expectedDue([], makePayment({ out: makeTakenOut() })).day, '2026-12-15');
});
