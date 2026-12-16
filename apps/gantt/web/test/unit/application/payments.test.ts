// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording money received: the receipt goes to the store, and the official rate is prefilled or left to the person.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttPayment, PaymentChange } from '../../../../design-system/index.d.ts';
import type { PaymentsStore } from '../../../src/application/ports.ts';
import { officialRate, saveReceipt } from '../../../src/application/payments.ts';
import { reporter } from '../../fixtures.ts';

const payment: GanttPayment = {
  id: 'PL-1',
  project: 'acme',
  title: 'Launch',
  epic: null,
  task: null,
  amount: 1000,
  currency: 'EUR',
  dueByContract: '2026-12-28',
  termsDays: 10,
  invoices: [],
  received: [{ date: '2026-12-02', amount: 200, rate: 1.07, rateSource: 'nbu' }],
};
const change: PaymentChange = { action: 'receipt.add', by: 'dev-1', comment: 'bank', summary: 'Received 200 €' };

function store(
  rate: () => Promise<number | null>,
  save: PaymentsStore['save'] = (p) => Promise.resolve({ ...p, log: [] }),
): PaymentsStore {
  return { save, rate };
}

void test('a receipt goes to the store with its change; the saved payment comes back', async () => {
  const sent: [GanttPayment, PaymentChange][] = [];
  const saved = await saveReceipt(
    store(
      () => Promise.resolve(1),
      (p, c) => {
        sent.push([p, c]);
        return Promise.resolve({ ...p, log: [] });
      },
    ),
    payment,
    change,
  );
  assert.deepEqual([sent, saved.log], [[[payment, change]], []]);
});

void test("the server's refusal reaches the form as the rejection", async () => {
  await assert.rejects(
    saveReceipt(
      store(
        () => Promise.resolve(1),
        () => Promise.reject(new Error('a comment is required')),
      ),
      payment,
      change,
    ),
    /a comment is required/,
  );
});

void test('the official rate, null when it has none, null when it did not answer, which is reported', async () => {
  const reported = reporter();
  const rates = [
    await officialRate(
      store(() => Promise.resolve(1.0749)),
      reported,
    )('2026-12-01', 'EUR'),
    await officialRate(
      store(() => Promise.resolve(null)),
      reported,
    )('2026-12-01', 'USDT'),
    await officialRate(
      store(() => Promise.reject(new Error('the rate source did not answer'))),
      reported,
    )('2026-12-01', 'EUR'),
  ];
  assert.deepEqual(rates, [1.0749, null, null]);
  assert.deepEqual(reported.reports, [
    ['the rate source did not answer', { action: 'read the official rate', date: '2026-12-01', currency: 'EUR' }],
  ]);
});
