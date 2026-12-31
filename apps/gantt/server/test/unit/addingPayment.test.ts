// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment added by hand (#564): what is kept of what was sent, what the server sets itself, and what is refused.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf, type StandingChange } from '@vikha/domain';
import { addedId, addedPayment, isAddedHere, type PaymentSent } from '../../src/domain/addingPayment.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { AWAITED, makePaymentSent, makeTermsGround, makeUnique, NOT_AGREED, standingChange } from '../openPayments.ts';

/** The payment made of what was sent on 3 Dec 2026 at 14:05, over a plan of the website paid in dollars and euros. */
function added(
  sent: PaymentSent,
  change: Omit<StandingChange, 'summary'> = standingChange('payment.add'),
): ReturnType<typeof addedPayment> {
  return addedPayment(sent, { ...makeTermsGround(), change });
}

test('AC1: a payment is kept as it was agreed, of no milestone, nothing invoiced or received, with who added it and when', () => {
  const line = { at: '2026-12-03T14:05', by: 'pm-1', action: 'payment.add', comment: 'agreed on the call' };
  assert.deepEqual(
    added(
      makePaymentSent({ title: ' Second part ' }),
      standingChange('payment.add', { comment: 'agreed on the call' }),
    ),
    {
      ...{ project: 'acmewebsite', title: 'Second part', amount: moneyOf(1200.5, 'USD'), dueByContract: '2027-01-15' },
      ...{ termsDays: 0, label: 'Acme — Website', epic: null, task: null, trigger: 'after' },
      ...{ invoices: [], received: [] },
      log: [{ ...line, summary: 'Payment added: 1200.50 USD, date by contract 2027-01-15' }],
    },
  );
});

test('AC2 AC3 AC4: its day, its amount and whether it comes at all may each be not settled', () => {
  const open = [
    added(makePaymentSent({ amount: null, amountWhy: 'notAgreed', currency: 'EUR', dueByContract: null })),
    added(makePaymentSent({ amount: null, amountWhy: 'client', awaitedSince: '2026-11-20', currency: 'EUR' })),
    added(makePaymentSent({ question: { on: 'the board decides' } })),
  ];
  assert.deepEqual(
    open.map(({ amount, dueByContract, question }) => [amount, dueByContract, question]),
    [
      [NOT_AGREED, null, undefined],
      [AWAITED, '2027-01-15', undefined],
      [moneyOf(1200.5, 'USD'), '2027-01-15', { on: 'the board decides', by: 'pm-1', at: '2026-12-03T14:05' }],
    ],
  );
  assert.deepEqual(
    open.map(({ log }) => log[0].summary),
    [
      'Payment added: not agreed, in EUR, date by contract not agreed',
      'Payment added: worked out by the client since 2026-11-20, in EUR, date by contract 2027-01-15',
      'Payment added: 1200.50 USD, date by contract 2027-01-15, in question: «the board decides»',
    ],
  );
});

test.each([
  [{ project: 'lumenworks' }, 'the plan has no such project'],
  [{ title: ' ' }, 'the payment needs a title (up to 500 characters)'],
  [{ amount: 0 }, 'the amount must be above zero'],
  [{ amount: -5 }, 'the amount must be above zero'],
  [{ amount: null }, 'say why there is no amount: it is not agreed yet, or the client works it out'],
  [{ currency: 'CHF' }, 'CHF is not a currency the plan has a rate for'],
  [{ dueByContract: '2027-02-30' }, '2027-02-30 is not a day of the calendar'],
  [{ question: { on: '' } }, 'say what the payment depends on (up to 500 characters)'],
] satisfies [Partial<PaymentSent>, string][])(
  'AC7: something missing or not valid adds nothing: %j',
  (over, reason) => {
    assert.throws(() => added(makePaymentSent(over)), new RefusedError(reason));
  },
);

test('AC7: it is added by a person of the plan, who need not say why', () => {
  assert.throws(
    () => added(makePaymentSent(), standingChange('payment.add', { by: 'stranger' })),
    new RefusedError('who enters it is not a person of the plan'),
  );
  assert.equal(added(makePaymentSent()).log[0].comment, '');
});

test('the id of a payment added here is told from any other', () => {
  const id = addedId(makeUnique());
  assert.equal(id, `added-${makeUnique()}`);
  assert.deepEqual(['PL-1', 'added-1', `x${id}`, `${id}0`, id].map(isAddedHere), [false, false, false, false, true]);
});
