// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment taken out and put back (#564): what is kept of it, and what is refused while it is out or has no amount.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { putBack, refuseNoAmount, refuseWhileOut, takenOut } from '../../src/domain/standing.ts';
import { makeOut, makeUnpaid, NOT_AGREED, standingChange } from '../openPayments.ts';
import { storedPayment } from '../support.ts';

/** The people of the plan. */
const PEOPLE = new Set(['pm-1']);

/** The moment of each change here. */
const AT = '2026-12-03T14:05';

test.each([
  ['wontCome', 'Taken out: it will not come'],
  ['mistake', 'Taken out: added by mistake'],
] as const)('AC6: a payment taken out keeps how, why, who and when: %s', (kind, summary) => {
  const change = standingChange('payment.out', { comment: ' the client stopped ' });
  assert.deepEqual(takenOut(makeUnpaid(), kind, { change, people: PEOPLE, at: AT }), {
    out: { kind, comment: 'the client stopped', by: 'pm-1', at: AT },
    step: { at: AT, by: 'pm-1', action: 'payment.out', summary, comment: 'the client stopped' },
  });
});

test.each([
  [makeUnpaid(), { comment: ' ' }, 'a comment is required (up to 2000 characters)'],
  [makeUnpaid(), { by: 'stranger' }, 'who enters it is not a person of the plan'],
  [makeUnpaid({ out: makeOut() }), {}, 'The payment is taken out already.'],
  [
    storedPayment('PL-1'),
    {},
    'Money was received on this payment: it is not taken out. Delete the money first if it was entered by mistake.',
  ],
] as const)('AC6 AC7: a payment is not taken out: case %#', (payment, over, reason) => {
  const change = standingChange('payment.out', over);
  assert.throws(() => takenOut(payment, 'mistake', { change, people: PEOPLE, at: AT }), new RefusedError(reason));
});

test('AC6: a payment put back keeps in its history how it was taken out, and needs no reason', () => {
  const change = standingChange('payment.back');
  assert.deepEqual(putBack(makeUnpaid({ out: makeOut() }), { change, people: PEOPLE, at: AT }), {
    ...{ at: AT, by: 'pm-1', action: 'payment.back', summary: 'Put back', comment: '' },
    before: { out: makeOut() },
  });
});

test('AC7: a payment that is not out is not put back, nor any by somebody the plan does not name', () => {
  const change = standingChange('payment.back');
  assert.throws(
    () => putBack(makeUnpaid(), { change, people: PEOPLE, at: AT }),
    new RefusedError('The payment is not taken out: there is nothing to put back.'),
  );
  const strange = standingChange('payment.back', { by: 'stranger' });
  assert.throws(
    () => putBack(makeUnpaid({ out: makeOut() }), { change: strange, people: PEOPLE, at: AT }),
    new RefusedError('who enters it is not a person of the plan'),
  );
});

test('AC6: a payment taken out is changed in nothing else until it is put back', () => {
  assert.throws(() => {
    refuseWhileOut(makeUnpaid({ out: makeOut() }));
  }, new RefusedError('The payment is taken out: put it back first.'));
  assert.doesNotThrow(() => {
    refuseWhileOut(makeUnpaid());
  });
});

test('AC2: money is received only on a payment with its amount', () => {
  assert.throws(() => {
    refuseNoAmount(makeUnpaid({ amount: NOT_AGREED }));
  }, new RefusedError('The payment has no amount yet: write it before the money received.'));
  assert.doesNotThrow(() => {
    refuseNoAmount(makeUnpaid());
  });
});
