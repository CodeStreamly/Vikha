// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording money received: a receipt is checked before it is kept, and every kept change is logged with who, when,
 * what and why.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf, type GanttReceipt, type ReceiptAction, type ReceiptChange } from '@vikha/domain';
import { logged, record, RefusedError } from '../../src/domain/recording.ts';
import { receiptShown } from '../../src/domain/stored.ts';
import { makeInvoicedReceipt } from '../factories.ts';
import { storedPayment } from '../support.ts';

/** The people of the plan. */
const PEOPLE = new Set(['dev-1', 'pm-1']);

/** A receipt in euros on 3 Dec at the NBU's rate. */
const EUR_RECEIPT: GanttReceipt = { date: '2026-12-03', amount: 200, rate: 1.07, rateSource: 'nbu' };

/** A change by pm-1 with its comment and summary; any of them may be given. */
function makeChange(action: ReceiptAction = 'receipt.add', over: Partial<ReceiptChange> = {}): ReceiptChange {
  return { action, by: 'pm-1', comment: 'bank statement', summary: 'Received 200 € on 3 Dec', ...over };
}

/** The receipts of the first fixture payment, as the page sends them. */
function held(): GanttReceipt[] {
  return storedPayment('PL-1').received.map(receiptShown);
}

/** Record these receipts on the first fixture payment on 3 Dec. */
function recordOn(received: GanttReceipt[], change: ReceiptChange = makeChange()): ReturnType<typeof record> {
  return record(storedPayment('PL-1'), received, { change, people: PEOPLE, today: '2026-12-03' });
}

test('a receipt is kept in day order', () => {
  assert.deepEqual(
    recordOn([EUR_RECEIPT, ...held()]).map((r) => r.date),
    ['2026-12-02', '2026-12-03'],
  );
});

test('fixing and removing keep the count the action says', () => {
  const [first] = held();
  assert.deepEqual(
    recordOn([{ ...EUR_RECEIPT, ...first, amount: 900 }], makeChange('receipt.edit'))[0]?.amount,
    moneyOf(900, 'EUR'),
  );
  assert.deepEqual(recordOn([], makeChange('receipt.delete')), []);
  assert.throws(() => recordOn([], makeChange('receipt.edit')), /receipt.edit does not match the receipts sent/);
});

test.each([
  [
    { date: '2026-12-04', amount: 200, rate: 1.07, rateSource: 'nbu' },
    '2026-12-04: the day money came cannot be after today',
  ],
  [{ date: '2026-12-03', amount: 0, rate: 1.07, rateSource: 'nbu' }, '2026-12-03: the amount must be above zero'],
  [{ date: '2026-12-03', amount: 1e12, rate: 1.07, rateSource: 'nbu' }, '2026-12-03: the amount must be above zero'],
  [{ date: '2026-12-03', amount: 200, rate: null }, '2026-12-03: a rate of EUR to USD above zero is needed'],
  [
    { date: '2026-12-03', amount: 200, rate: 1e6, rateSource: 'nbu' },
    '2026-12-03: a rate of EUR to USD above zero is needed',
  ],
  [{ date: '2026-12-03', amount: 200, rate: 1.07 }, '2026-12-03: the rate needs its source (nbu or manual)'],
] satisfies [GanttReceipt, string][])('a receipt that cannot be right is refused: %j', (receipt, reason) => {
  assert.throws(() => recordOn([receipt, ...held()]), new RefusedError(reason));
});

test('a receipt names an invoice of its payment by its id, or none', () => {
  const kept = recordOn([...held(), { ...EUR_RECEIPT, invoice: 'A-1' }]);
  assert.equal(kept.at(-1)?.invoice, 'A-1');
  assert.equal(recordOn([...held(), { ...EUR_RECEIPT, invoice: null }]).at(-1)?.invoice, null);
});

test.each(['receipt.add', 'receipt.edit'] as const)('an invoice the payment does not have is refused: %s', (action) => {
  const receipt = { ...EUR_RECEIPT, invoice: 'B-9' };
  const sent = action === 'receipt.add' ? [...held(), receipt] : [receipt];
  assert.throws(
    () => recordOn(sent, makeChange(action)),
    new RefusedError('2026-12-03: the payment has no invoice B-9'),
  );
});

test('a receipt kept with an invoice that is gone is still corrected, and brought back once deleted', () => {
  const payment = { ...storedPayment('PL-1'), invoices: [], received: [makeInvoicedReceipt()] };
  const books = { people: PEOPLE, today: '2026-12-03' };
  const sent = payment.received.map(receiptShown);
  const fixed = record(
    payment,
    sent.map((receipt) => ({ ...receipt, amount: 900 })),
    { change: makeChange('receipt.edit'), ...books },
  );
  assert.deepEqual(fixed, [makeInvoicedReceipt({ amount: moneyOf(900, 'EUR') })]);
  const restored = record({ ...payment, received: [] }, sent, { change: makeChange('receipt.restore'), ...books });
  assert.deepEqual(restored, [makeInvoicedReceipt()]);
});

test('dollars need no rate', () => {
  const p = storedPayment('PL-5');
  const sent = [...p.received.map(receiptShown), { date: '2026-12-01', amount: 50 }];
  const kept = record(p, sent, { change: makeChange(), people: PEOPLE, today: '2026-12-03' });
  assert.deepEqual(kept.at(-1), { date: '2026-12-01', amount: moneyOf(50, 'USD') });
});

test.each([
  [{ by: 'stranger' }, 'who enters it is not a person of the plan'],
  [{ comment: '  ' }, 'a comment is required (up to 2000 characters)'],
  [{ comment: 'x'.repeat(2001) }, 'a comment is required (up to 2000 characters)'],
  [{ summary: '' }, 'the change needs its summary (up to 500 characters)'],
  [{ summary: 'x'.repeat(501) }, 'the change needs its summary (up to 500 characters)'],
] satisfies [Partial<ReceiptChange>, string][])('who, why and what are required: %j', (over, reason) => {
  assert.throws(() => recordOn([EUR_RECEIPT, ...held()], makeChange('receipt.add', over)), new RefusedError(reason));
});

test('a restore asks no reason, but still its author and summary, and a comment within the limit', () => {
  const restore = (over: Partial<ReceiptChange>): ReceiptChange => makeChange('receipt.restore', over);
  assert.equal(recordOn([EUR_RECEIPT, ...held()], restore({ comment: '' })).length, 2);
  assert.throws(() => recordOn([EUR_RECEIPT, ...held()], restore({ comment: '', by: 'stranger' })), RefusedError);
  assert.throws(() => recordOn([EUR_RECEIPT, ...held()], restore({ comment: 'x'.repeat(2001) })), RefusedError);
  assert.equal(recordOn([EUR_RECEIPT, ...held()], restore({ comment: 'x'.repeat(2000) })).length, 2);
  assert.throws(() => recordOn(held(), restore({ comment: '' })), /receipt.restore does not match the receipts sent/);
});

test('the log entry says who, when, what and why', () => {
  assert.deepEqual(logged(makeChange('receipt.add', { comment: ' bank statement ' }), '2026-12-03T14:05'), {
    at: '2026-12-03T14:05',
    by: 'pm-1',
    action: 'receipt.add',
    summary: 'Received 200 € on 3 Dec',
    comment: 'bank statement',
  });
});

test('a refusal is named as such in a report', () => {
  assert.equal(new RefusedError('no').name, 'RefusedError');
});

test('#815 AC1: a line names the agent that made the change for its person, and nobody when the person made it', () => {
  const lines = [makeChange('receipt.add', { agent: 'Agent' }), makeChange()].map((change) => logged(change, 'now'));
  assert.deepEqual(
    lines.map((line) => ['agent' in line, line.agent, line.by]),
    [
      [true, 'Agent', 'pm-1'],
      [false, undefined, 'pm-1'],
    ],
  );
});
