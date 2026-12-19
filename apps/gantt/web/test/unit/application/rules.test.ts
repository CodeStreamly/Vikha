// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The domain's rules GanttApp is given: a payment's expected day from the shared domain, in the design system's shape
 * `{day, basis, from}`, the answer the bundle's own `GanttPay.expectedDue` gives on the same plan (each expected value
 * below is the bundle's answer, read from it once by hand).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttDataShape, GanttItem } from '../../../../design-system/index.d.ts';
import { DOMAIN_RULES, paymentDue } from '../../../src/application/rules.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { makePayment, plan } from '../../fixtures.ts';

/** A plan of 3 Dec 2026 whose one item is Acme's launch milestone, due 11 Dec 2026 unless `over` says. */
function planWith(over: Partial<GanttItem> = {}): GanttDataShape {
  const items = plan(['ACME-1']).items.map((item) => ({ ...item, type: 'epic' as const, due: '2026-12-11', ...over }));
  return prepare({ ...plan(), items });
}

void test('GanttApp is given the expected day as its one rule, the same object at every read', () => {
  assert.deepEqual(Object.keys(DOMAIN_RULES), ['expectedDue']);
  assert.equal(DOMAIN_RULES.expectedDue, paymentDue);
});

void test('a payment of no milestone, or of a key the plan lacks, is expected by contract, counted from no day', () => {
  const byContract = { day: '2026-12-28', basis: 'contract', from: null };
  assert.deepEqual(paymentDue(planWith(), makePayment()), byContract);
  assert.deepEqual(paymentDue(planWith(), makePayment({ epic: 'LUMEN-9' })), byContract);
});

void test('a prepayment of a milestone is expected by contract, whatever its milestone and invoices', () => {
  const payment = makePayment({
    epic: 'ACME-1',
    trigger: 'before',
    invoices: [{ number: '7', date: '2026-12-01', amount: 500 }],
  });
  assert.deepEqual(paymentDue(planWith(), payment), { day: '2026-12-28', basis: 'contract', from: null });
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

void test('an invoiced payment is counted from its first invoice, whichever order the invoices come in', () => {
  const invoices = [
    { number: '8', date: '2026-12-05', amount: 400 },
    { number: '7', date: '2026-12-02', amount: 600 },
  ];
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
