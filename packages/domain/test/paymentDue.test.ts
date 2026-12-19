// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment's expected day, as the design system's `GanttPay.info` counts it: a prepayment and a payment of no
 * milestone by contract; a payment on acceptance from its first invoice plus its terms, else forecast from its
 * milestone's due day, or the day it closed once done, plus its terms.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { expectedDue } from '../src/paymentDue.ts';
import { makePayment, makeWork } from './plans.ts';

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
  const invoice = (date: string): { number: string; date: string; amount: number } => ({
    number: date,
    date,
    amount: 500,
  });
  const payment = makePayment({ invoices: [invoice('2026-12-09'), invoice('2026-12-02'), invoice('2026-12-05')] });
  assert.deepEqual(expectedDue([milestone()], payment), { day: '2026-12-12', basis: 'invoice' });
});
