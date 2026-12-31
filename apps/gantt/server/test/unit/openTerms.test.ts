// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What of a payment's terms may be left open (#564): an amount not agreed or worked out by the client, and a question
 * whether the payment comes; what is kept of each, what is refused, and what answers it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf, type TermsChange } from '@vikha/domain';
import type { TermsSent } from '../../src/domain/askedTerms.ts';
import { changedTerms, type TermsAsked } from '../../src/domain/changingTerms.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { termsOf, type StoredPayment } from '../../src/domain/stored.ts';
import { makeLogEntry } from '../factories.ts';
import { termsChange } from '../moneyServices.ts';
import { AWAITED, makeQuestion, makeTermsGround, makeUnpaid, NOT_AGREED } from '../openPayments.ts';
import { storedPayment } from '../support.ts';

/** What the change is asked of the payment on 3 Dec 2026 at 14:05, 95 % of an amount counting as paid. */
function ask(
  asked: TermsAsked,
  payment: StoredPayment = makeUnpaid(),
  change: TermsChange = termsChange(),
): ReturnType<typeof changedTerms> {
  return changedTerms(payment, asked, { ...makeTermsGround(), change });
}

/** The payment's terms after these are sent, and the words of the change. */
function sent(terms: TermsSent, payment?: StoredPayment): unknown[] {
  const { terms: kept, summary } = ask({ terms }, payment);
  return [kept.amount, kept.question, summary];
}

test('AC2 AC3: an amount is said not to be agreed, or to be worked out by the client since a day', () => {
  assert.deepEqual(
    [
      sent({ amount: null, amountWhy: 'notAgreed', awaitedSince: null }),
      sent({ amount: null, amountWhy: 'client', awaitedSince: '2026-12-03' }),
    ],
    [
      [NOT_AGREED, undefined, 'Payment changed: amount 1000.00 EUR → not agreed, in EUR'],
      [
        { ...AWAITED, since: '2026-12-03' },
        undefined,
        'Payment changed: amount 1000.00 EUR → worked out by the client since 2026-12-03, in EUR',
      ],
    ],
  );
});

test('AC3: the amount written ends why there was none and the day it was awaited since', () => {
  const payment = makeUnpaid({ amount: AWAITED });
  const [amount, , summary] = sent({ amount: 700, amountWhy: null, awaitedSince: null }, payment);
  assert.deepEqual(
    [amount, sent({ amount: 700 }, payment)[0], summary],
    [
      moneyOf(700, 'EUR'),
      moneyOf(700, 'EUR'),
      'Payment changed: amount worked out by the client since 2026-11-20, in EUR → 700.00 EUR',
    ],
  );
});

test('of an amount not known a change says only what it names: why, the day, the currency or none of them', () => {
  const payment = makeUnpaid({ amount: AWAITED });
  assert.deepEqual(
    [
      sent({ awaitedSince: '2026-12-01' }, payment)[0],
      sent({ amountWhy: 'notAgreed' }, payment)[0],
      sent({ amountWhy: 'client', awaitedSince: '2026-12-01' })[0],
      sent({ currency: 'USD' }, payment)[0],
      sent({ title: 'Launch' }, payment)[0],
    ],
    [
      { ...AWAITED, since: '2026-12-01' },
      NOT_AGREED,
      { ...AWAITED, since: '2026-12-01' },
      { ...AWAITED, currency: 'USD' },
      AWAITED,
    ],
  );
});

const TWO_THINGS = 'a payment has its amount or says why there is none, not both';
const NO_REASON = 'say why there is no amount: it is not agreed yet, or the client works it out';
const NO_DAY = 'the amount the client works out is awaited since a day, today at the latest';

test.each([
  [{ amount: null }, NO_REASON],
  [{ amount: null, amountWhy: null }, NO_REASON],
  [{ amount: 5, amountWhy: 'client' }, TWO_THINGS],
  [{ awaitedSince: '2026-12-01' }, TWO_THINGS],
  [{ amountWhy: 'client' }, NO_DAY],
  [{ amountWhy: 'client', awaitedSince: '2026-12-04' }, NO_DAY],
  [{ amountWhy: 'client', awaitedSince: '2026-11-31' }, NO_DAY],
  [
    { amountWhy: 'notAgreed', awaitedSince: '2026-12-01' },
    'only an amount the client works out is awaited since a day',
  ],
  [{ amountWhy: 'notAgreed', currency: 'USDT' }, 'USDT is not a currency the plan has a rate for'],
  [{ question: { on: ' ' } }, 'say what the payment depends on (up to 500 characters)'],
  [{ question: { on: 'x'.repeat(501) } }, 'say what the payment depends on (up to 500 characters)'],
] satisfies [TermsSent, string][])(
  'AC7: terms left open in a way that is not valid are refused: %j',
  (terms, reason) => {
    assert.throws(() => ask({ terms }), new RefusedError(reason));
  },
);

test('AC4: a payment depends on something said in 500 characters, the most there may be', () => {
  const longest = 'x'.repeat(500);
  assert.equal(ask({ terms: { question: { on: longest } } }).terms.question?.on, longest);
});

test('AC4: a change with no reason is refused for that when there was no question for it to end', () => {
  const silent = termsChange('payment.edit', { comment: '' });
  assert.throws(
    () => ask({ terms: { question: null } }, makeUnpaid(), silent),
    new RefusedError('a comment is required (up to 2000 characters)'),
  );
});

test('a payment with money received keeps its amount', () => {
  assert.throws(
    () => ask({ terms: { amount: null, amountWhy: 'notAgreed' } }, storedPayment('PL-1')),
    new RefusedError('money was already received on this payment: it keeps its amount'),
  );
});

test('AC4: a payment put in question keeps what it depends on, who said so and when; new words are said anew', () => {
  const said = { by: 'pm-1', at: '2026-12-03T14:05' };
  const payment = makeUnpaid({ question: makeQuestion({ by: 'dev-1' }) });
  const [, asked, summary] = sent({ question: { on: ' the board decides ' } });
  assert.deepEqual(
    [asked, summary, sent({ question: { on: 'the budget' }, title: 'x' }, payment)[1]],
    [
      { on: 'the board decides', ...said },
      'Payment changed: in question no → «the board decides»',
      { on: 'the budget', ...said },
    ],
  );
});

test('AC4: the same words sent back with another change stay said by whom and when they were', () => {
  const question = makeQuestion({ by: 'dev-1' });
  const kept = sent({ question: { on: question.on }, title: 'Launch' }, makeUnpaid({ question }))[1];
  assert.deepEqual([kept, sent({ title: 'Launch' }, makeUnpaid({ question }))[1]], [question, question]);
});

test('AC4: a payment paid in full is put in no question, one paid in part is', () => {
  const paid = (amount: number): StoredPayment =>
    makeUnpaid({ received: [{ date: '2026-12-02', amount: moneyOf(amount, 'EUR') }] });
  const terms = { question: { on: 'the board' } };
  assert.throws(
    () => ask({ terms }, paid(950)),
    new RefusedError('the payment is paid: nothing about it is in question'),
  );
  assert.equal(ask({ terms }, paid(949)).terms.question?.on, 'the board');
});

test('AC4: «it will come» only ends the question, asks no reason, and its line keeps the question alone', () => {
  const question = makeQuestion();
  const answer = { ...termsChange(), comment: '' };
  const { terms, before, summary } = ask({ terms: { question: null } }, makeUnpaid({ question }), answer);
  assert.deepEqual(
    [terms, before, summary],
    [termsOf(makeUnpaid()), { question }, 'Payment changed: in question «the board decides» → no'],
  );
});

test('the question ended together with another change, or by another act, needs its reason and keeps every term before it', () => {
  const payment = makeUnpaid({ question: makeQuestion() });
  const terms = { question: null, amount: 900 };
  assert.deepEqual(ask({ terms }, payment).before, termsOf(payment));
  const required = new RefusedError('a comment is required (up to 2000 characters)');
  assert.throws(() => ask({ terms }, payment, termsChange('payment.edit', { comment: '' })), required);
  const assigned = termsChange('payment.assign', { comment: '' });
  assert.throws(() => ask({ terms: { question: null } }, payment, assigned), required);
});

test('a question ended where there was none is no change', () => {
  assert.throws(
    () => ask({ terms: { question: null } }),
    new RefusedError('Nothing to change: the payment already has these values.'),
  );
});

test('AC4: the answer taken back from its line of the history puts the question back, and nothing else', () => {
  const answered = { ...makeLogEntry('payment.edit'), before: { question: makeQuestion({ by: 'dev-1' }) } };
  const { terms, summary } = ask({ step: 0 }, makeUnpaid({ title: 'New name', log: [answered] }));
  assert.deepEqual(
    [terms.title, terms.question, summary],
    [
      'New name',
      { on: 'the board decides', by: 'pm-1', at: '2026-12-03T14:05' },
      'Restored as before 2026-12-03 14:05: in question no → «the board decides»',
    ],
  );
});

test('terms put back bring back that there was no amount, and end a question asked since', () => {
  const before = { ...termsOf(makeUnpaid()), amount: AWAITED };
  const payment = makeUnpaid({ question: makeQuestion(), log: [{ ...makeLogEntry('payment.edit'), before }] });
  assert.deepEqual(ask({ step: 0 }, payment).terms, before);
});

test('a line that put a payment back changed none of its terms: there is nothing to go back to', () => {
  const out = { kind: 'mistake', comment: 'twice', by: 'pm-1', at: '2026-12-02T10:00' } as const;
  const log = [{ ...makeLogEntry('payment.back'), before: { out } }];
  assert.throws(() => ask({ step: 0 }, makeUnpaid({ log })), /did not change the payment/u);
});
