// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing a payment's own terms: what is refused and why, what the history says changed, and what goes back.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf, type PaymentTerms, type TermsChange } from '@vikha/domain';
import { changedTerms, type TermsAsked } from '../../src/domain/changingTerms.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { stepShown, termsOf, type StoredPayment, type StoredTerms } from '../../src/domain/stored.ts';
import { makeLogEntry } from '../factories.ts';
import { termsChange } from '../moneyServices.ts';
import { storedPayment } from '../support.ts';

/** What the change is asked of these terms, on this payment, by this change. */
function ask(
  asked: TermsAsked,
  payment: StoredPayment = storedPayment('PL-1'),
  change: TermsChange = termsChange(),
): ReturnType<typeof changedTerms> {
  return changedTerms(payment, asked, {
    change,
    people: new Set(['dev-1', 'pm-1']),
    projects: new Map([
      ['acmewebsite', 'Acme — Website'],
      ['lumenworks', 'Lumen Works'],
    ]),
    currencies: new Set(['USD', 'EUR']),
    ...{ today: '2026-12-03', at: '2026-12-03T14:05', paidShare: 0.95 },
  });
}

/** The first payment after a change that kept these terms as those before it. */
function changedFrom(before: Partial<StoredTerms>, payment = storedPayment('PL-1')): StoredPayment {
  const step = { ...makeLogEntry('payment.edit'), before: { ...termsOf(payment), ...before } };
  return { ...payment, log: [makeLogEntry('receipt.add'), step] };
}

test('AC2: the history says what changed from what to what, both projects by name', () => {
  const free = { ...storedPayment('PL-1'), received: [] };
  const terms = {
    ...{ project: 'lumenworks', title: ' Launch, part 1 ', amount: 1200.5, currency: 'USD' },
    ...{ dueByContract: null, termsDays: 14 },
  };
  assert.deepEqual(ask({ terms }, free), {
    before: termsOf(free),
    terms: {
      ...{ project: 'lumenworks', title: 'Launch, part 1', amount: moneyOf(1200.5, 'USD') },
      ...{ dueByContract: null, termsDays: 14 },
    },
    summary:
      'Payment changed: project Acme — Website → Lumen Works; title «Launch payment» → «Launch, part 1»; ' +
      'amount 1000.00 EUR → 1200.50 USD; date by contract 2026-12-28 → not agreed; terms 10 d → 14 d',
  });
});

test('AC2: only what changed is told, and what was not sent stays', () => {
  const { terms, summary } = ask({ terms: { amount: 900 } });
  assert.deepEqual(
    [terms, summary],
    [
      { ...termsOf(storedPayment('PL-1')), amount: moneyOf(900, 'EUR') },
      'Payment changed: amount 1000.00 EUR → 900.00 EUR',
    ],
  );
});

test('AC2: a payment of no project is told by the name it was filed under, one that left the plan by its id', () => {
  const gone = { ...storedPayment('PL-3'), project: 'dropped' };
  assert.deepEqual(
    [storedPayment('PL-3'), gone].map((payment) => ask({ terms: { project: 'lumenworks' } }, payment).summary),
    [
      'Payment changed: project «Unknown» (not in the plan) → Lumen Works',
      'Payment changed: project dropped → Lumen Works',
    ],
  );
});

test.each([
  [{ comment: ' ' }, 'a comment is required (up to 2000 characters)'],
  [{ comment: ' ', action: 'payment.restore' }, 'a comment is required (up to 2000 characters)'],
  [{ comment: 'x'.repeat(2001) }, 'a comment is required (up to 2000 characters)'],
  [{ by: 'stranger' }, 'who enters it is not a person of the plan'],
] satisfies [Partial<TermsChange>, string][])('AC3: a change needs its reason and its author: %j', (over, reason) => {
  assert.throws(
    () => ask({ terms: { amount: 900 } }, storedPayment('PL-1'), termsChange('payment.edit', over)),
    new RefusedError(reason),
  );
});

test.each([
  [{ project: 'elsewhere' }, 'the plan has no such project'],
  [{ title: '  ' }, 'the payment needs a title (up to 500 characters)'],
  [{ title: 'x'.repeat(501) }, 'the payment needs a title (up to 500 characters)'],
  [{ amount: 0 }, 'the amount must be above zero'],
  [{ amount: 0.004 }, 'the amount must be above zero'],
  [{ amount: 1e12 }, 'the amount must be above zero'],
  [{ currency: 'USDT' }, 'USDT is not a currency the plan has a rate for'],
  [{ dueByContract: '2026-02-30' }, '2026-02-30 is not a day of the calendar'],
  [{ termsDays: -1 }, 'the terms must be whole days, from 0 to 3650'],
  [{ termsDays: 1.5 }, 'the terms must be whole days, from 0 to 3650'],
  [{ termsDays: 3651 }, 'the terms must be whole days, from 0 to 3650'],
] satisfies [Partial<PaymentTerms>, string][])('AC3: terms that are not valid are refused: %j', (terms, reason) => {
  assert.throws(() => ask({ terms }), new RefusedError(reason));
});

test('AC3: a payment of no project is not changed until it gets one', () => {
  assert.throws(
    () => ask({ terms: { amount: 2 } }, storedPayment('PL-3')),
    new RefusedError('the payment needs a project of the plan'),
  );
});

test('AC3: a change that changes nothing is refused', () => {
  assert.throws(
    () => ask({ terms: { title: 'Launch payment ', amount: 1000 } }),
    new RefusedError('Nothing to change: the payment already has these values.'),
  );
});

test('the longest title, the longest terms and terms of no days are taken', () => {
  const longest = ask({ terms: { title: 'x'.repeat(500), termsDays: 3650 } }).terms;
  assert.deepEqual(
    [longest.title.length, longest.termsDays, ask({ terms: { termsDays: 0 } }).terms.termsDays],
    [500, 3650, 0],
  );
});

test('the currency stays while money received is in it, and changes with the invoices once there is none', () => {
  assert.throws(
    () => ask({ terms: { currency: 'USD' } }),
    new RefusedError('money was already received in EUR: delete those receipts before changing the currency'),
  );
  const free = { ...storedPayment('PL-1'), received: [] };
  assert.deepEqual(ask({ terms: { currency: 'USD' } }, free).terms.amount, moneyOf(1000, 'USD'));
});

test('a payment in a currency the plan lost its rate for still changes in all else', () => {
  const odd = { ...storedPayment('PL-1'), amount: moneyOf(1000, 'CHF') };
  assert.deepEqual(ask({ terms: { amount: 900 } }, odd).terms.amount, moneyOf(900, 'CHF'));
});

test('an amount below the money already received is kept', () => {
  assert.deepEqual(ask({ terms: { amount: 1 } }).terms.amount, moneyOf(1, 'EUR'));
});

test('AC4: a restore puts back every value from before the line it names, and says before when', () => {
  const before = { project: 'lumenworks', title: 'Old name', amount: moneyOf(800, 'EUR') };
  const { terms, summary } = ask({ step: 1 }, changedFrom(before));
  assert.deepEqual(
    [terms, summary],
    [
      { ...before, dueByContract: '2026-12-28', termsDays: 10 },
      'Restored as before 2026-12-03 14:05: project Acme — Website → Lumen Works; ' +
        'title «Launch payment» → «Old name»; amount 1000.00 EUR → 800.00 EUR',
    ],
  );
});

test.each([0, 2])('AC4: line %d of the history, which changed no terms or is not there, is not restored', (step) => {
  assert.throws(
    () => ask({ step }, changedFrom({ amount: moneyOf(800, 'EUR') })),
    new RefusedError('This line of the history did not change the payment: there is nothing to restore.'),
  );
});

test('AC4: a restore to another currency is refused while money received is in this one', () => {
  assert.throws(
    () => ask({ step: 1 }, changedFrom({ amount: moneyOf(1000, 'USD') })),
    /money was already received in EUR/u,
  );
});

test('AC4: a line that changed the payment is shown with the values before it and its place in the history', () => {
  const [receipt, edit] = changedFrom({ amount: moneyOf(800.5, 'EUR') }).log.map(stepShown);
  assert.deepEqual(
    [receipt, edit],
    [
      makeLogEntry('receipt.add'),
      {
        ...makeLogEntry('payment.edit'),
        before: {
          ...{ project: 'acmewebsite', title: 'Launch payment', amount: 800.5, currency: 'EUR' },
          ...{ dueByContract: '2026-12-28', termsDays: 10, step: 1 },
          ...{ amountWhy: null, awaitedSince: null, question: null },
        },
      },
    ],
  );
});

test('a line from when the payment had no project offers nothing to restore', () => {
  assert.deepEqual(changedFrom({ project: null }).log.map(stepShown)[1], makeLogEntry('payment.edit'));
});
