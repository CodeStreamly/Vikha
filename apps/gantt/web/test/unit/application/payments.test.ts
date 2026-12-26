// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing a payment: what its window saved goes to the store, and the official rate is prefilled or left to the person.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttPayment, PaymentChange } from '../../../../design-system/index.d.ts';
import type { PaymentsStore } from '../../../src/application/ports.ts';
import { officialRate, savePayment } from '../../../src/application/payments.ts';
import { makePayment, reporter } from '../../fixtures.ts';

const payment = makePayment();
const change: PaymentChange = { action: 'receipt.add', by: 'dev-1', comment: 'bank', summary: 'Received 200 €' };

function store(
  rate: () => Promise<number | null>,
  save: PaymentsStore['save'] = (p) => Promise.resolve({ ...p, log: [] }),
): PaymentsStore {
  return { save, rate };
}

void test('a receipt goes to the store with its change; the saved payment comes back', async () => {
  const sent: [GanttPayment, PaymentChange][] = [];
  const saved = await savePayment(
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
    savePayment(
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

void test('a change of an invoice is refused with its reason, and nothing goes to the store', async () => {
  const sent: string[] = [];
  const invoices = store(
    () => Promise.resolve(1),
    (p, { action }) => {
      sent.push(action);
      return Promise.resolve(p);
    },
  );
  await assert.rejects(savePayment(invoices, payment, { ...change, action: 'invoice.add' }), {
    message: 'Vikha does not keep changes of an invoice yet',
  });
  assert.deepEqual(sent, []);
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
