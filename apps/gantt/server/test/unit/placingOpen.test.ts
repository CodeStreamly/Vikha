// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Payments not settled yet on the chart (#564, #132): what is shown of one with no amount, in question or taken out, and
 * where one with no agreed day stands.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { place } from '../../src/domain/placing.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import type { StoredPayment } from '../../src/domain/stored.ts';
import { AWAITED, makeOut, makeQuestion, makeUnpaid, NOT_AGREED } from '../openPayments.ts';
import { sources, storedPayment } from '../support.ts';

/** These payments on the fixtures' plan. */
function placed(...payments: StoredPayment[]): ReturnType<typeof place> {
  return place(payments, buildPlan(sources()));
}

test('AC2 AC3: a payment with no amount is drawn on its day and says why there is none', () => {
  const { payments } = placed(makeUnpaid({ amount: NOT_AGREED }), makeUnpaid({ id: 'PL-7', amount: AWAITED }));
  assert.deepEqual(
    payments.map(({ amount, currency, amountWhy, awaitedSince }) => [amount, currency, amountWhy, awaitedSince]),
    [
      [null, 'EUR', 'notAgreed', null],
      [null, 'EUR', 'client', '2026-11-20'],
    ],
  );
});

test('AC4 AC6: a question and how a payment was taken out are shown with it, and one with neither says nothing of them', () => {
  const { payments } = placed(makeUnpaid({ question: makeQuestion(), out: makeOut() }), makeUnpaid({ id: 'PL-7' }));
  assert.deepEqual(
    payments.map((payment) => [payment.question, payment.out, 'question' in payment, 'out' in payment]),
    [
      [makeQuestion(), makeOut(), true, true],
      [undefined, undefined, false, false],
    ],
  );
});

test('AC1 AC2: a payment with no agreed day is listed apart under its project, with all that is not settled of it', () => {
  const undated = makeUnpaid({ epic: null, dueByContract: null, amount: NOT_AGREED, question: makeQuestion() });
  const { payments, unplaced } = placed(undated);
  assert.deepEqual(
    [
      payments,
      unplaced.map(({ project, reason, amount, amountWhy, question }) => [
        project,
        reason,
        amount,
        amountWhy,
        question,
      ]),
    ],
    [[], [['acmewebsite', 'noDate', null, 'notAgreed', makeQuestion()]]],
  );
});

test('#132: a prepayment with no day by contract stays with its project, though it names a milestone', () => {
  const prepaid = makeUnpaid({ epic: 'AC-2', dueByContract: null, trigger: 'before' });
  const { unplaced, payments } = placed(prepaid, { ...prepaid, id: 'PL-7', trigger: 'after' });
  assert.deepEqual([unplaced.map(({ id }) => id), payments.map(({ id }) => id)], [['PL-1'], ['PL-7']]);
});

test('money received on a payment with no agreed day is drawn on the day it came', () => {
  const { unplaced, payments } = placed({ ...storedPayment('PL-1'), epic: null, dueByContract: null });
  assert.deepEqual([unplaced.length, payments.length], [0, 1]);
});
