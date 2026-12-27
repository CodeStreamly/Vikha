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

/** A store that writes to `sent` each action it is given to keep. */
function storeInto(sent: string[]): PaymentsStore {
  return store(
    () => Promise.resolve(1),
    (p, { action }) => {
      sent.push(action);
      return Promise.resolve(p);
    },
  );
}

void test('a change of an invoice is refused with its reason, and nothing goes to the store', async () => {
  const sent: string[] = [];
  await assert.rejects(savePayment(storeInto(sent), payment, { ...change, action: 'invoice.add' }), {
    message: 'Vikha does not keep changes of an invoice yet',
  });
  assert.deepEqual(sent, []);
});

for (const action of ['payment.add', 'payment.out', 'payment.back'] as const) {
  void test(`a payment added, taken out or put back is refused with its reason, nothing sent: ${action}`, async () => {
    const sent: string[] = [];
    await assert.rejects(savePayment(storeInto(sent), payment, { ...change, action }), {
      message: 'Vikha does not add a payment or take one out yet',
    });
    assert.deepEqual(sent, []);
  });
}

const unsettled: readonly (readonly [string, Partial<GanttPayment>])[] = [
  ['in question', { question: { on: 'the client signs' } }],
  ['with no amount agreed', { amount: null }],
];
for (const [what, terms] of unsettled) {
  void test(`a payment ${what} is refused with its reason, nothing sent, so it never looks saved`, async () => {
    const sent: string[] = [];
    const save = savePayment(storeInto(sent), { ...payment, ...terms }, { ...change, action: 'payment.edit' });
    await assert.rejects(save, { message: 'Vikha does not keep a payment in question or with no amount yet' });
    assert.deepEqual(sent, []);
  });
}

const otherDays: readonly (readonly [string, Partial<GanttPayment>])[] = [
  ['with no days of its own', { termsDays: null }],
  ['with working days', { termsDays: 10, termsKind: 'working' }],
];
for (const [what, terms] of otherDays) {
  void test(`a payment ${what} to pay in is refused with its reason, nothing sent, so it never looks saved`, async () => {
    const sent: string[] = [];
    const save = savePayment(storeInto(sent), { ...payment, ...terms }, { ...change, action: 'payment.edit' });
    await assert.rejects(save, {
      message: 'Vikha keeps a payment’s days to pay only as its own number of calendar days so far',
    });
    assert.deepEqual(sent, []);
  });
}

void test('a payment with calendar days, or whose window says nothing of its days, goes to the store', async () => {
  const sent: string[] = [];
  const unplaced = { ...payment };
  Reflect.deleteProperty(unplaced, 'termsDays');
  await savePayment(storeInto(sent), { ...payment, termsKind: 'calendar' }, { ...change, action: 'payment.edit' });
  await savePayment(storeInto(sent), unplaced, { ...change, action: 'payment.assign' });
  assert.deepEqual(sent, ['payment.edit', 'payment.assign']);
});

void test('the terms of a payment that has its amount and is in no question go to the store', async () => {
  const sent: string[] = [];
  await savePayment(storeInto(sent), { ...payment, question: null }, { ...change, action: 'payment.edit' });
  assert.deepEqual(sent, ['payment.edit']);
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
