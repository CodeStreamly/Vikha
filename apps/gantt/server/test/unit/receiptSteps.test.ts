// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a line of a payment's history keeps of the receipt it changed (#458): the receipt as it was and as it became, so
 * the page tells the change from its values in the reader's language.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttReceipt, LoggedReceipt, PaymentLogEntry, ReceiptAction } from '@vikha/domain';
import { receiptChanged } from '../../src/domain/restoring.ts';
import { stepShown } from '../../src/domain/stored.ts';
import { makeInvoicedReceipt, makeLogEntry, makeReceipt } from '../factories.ts';
import { deletedReceipt, receiptChange } from '../moneyServices.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** The receipt as a line of the history shows it, in euros. */
function inEuros(receipt: GanttReceipt | undefined): LoggedReceipt {
  assert.ok(receipt);
  return { ...receipt, currency: 'EUR' };
}

/** What each line says of its receipt, by its action. */
function toldBy(log: readonly PaymentLogEntry[] | undefined): [string, PaymentLogEntry['receipt']][] {
  return (log ?? []).map((line) => [line.action, line.receipt]);
}

test('#458: a delete, its «Undo», an edit and one more each keep the receipt before and after', async () => {
  const [money, , before] = await deletedReceipt();
  const save = (seen: number, received: GanttReceipt[], action: ReceiptAction): ReturnType<typeof money.save> =>
    money.save({ id: 'PL-1', seen, rights: OWNERS_RIGHTS }, received, receiptChange(action));
  await save(0, before, 'receipt.restore');
  const edited = before.map((receipt) => ({ ...receipt, amount: receipt.amount + 1 }));
  await save(2, edited, 'receipt.edit');
  const more = { date: '2026-12-01', amount: 5, rate: 1.1, rateSource: 'manual' as const };
  const saved = await save(3, [...edited, more], 'receipt.add');
  const [was, became] = [inEuros(before[0]), inEuros(edited[0])];
  assert.deepEqual(toldBy(saved.log), [
    ['receipt.delete', { before: was, after: null }],
    ['receipt.restore', { before: null, after: was }],
    ['receipt.edit', { before: was, after: became }],
    ['receipt.add', { before: null, after: inEuros(more) }],
  ]);
});

test('#458: a line shows the receipt in the currency it was in, not in the one the payment has now', () => {
  const receipt = { before: null, after: makeInvoicedReceipt() };
  const line = makeLogEntry('receipt.add');
  assert.deepEqual(stepShown({ ...line, receipt }, 0), {
    ...line,
    receipt: { before: null, after: { ...makeInvoicedReceipt(), amount: 150.5, currency: 'EUR' } },
  });
  assert.deepEqual(stepShown(line, 0), line);
});

test('#458: a change of more than one receipt, or of none, keeps no values', () => {
  const [one, other] = [makeReceipt(), makeInvoicedReceipt()];
  const [oneLater, otherLater] = [makeReceipt({ date: '2026-12-05' }), makeInvoicedReceipt({ date: '2026-12-05' })];
  assert.equal(receiptChanged([one], [one]), undefined);
  assert.equal(receiptChanged([], [one, other]), undefined);
  assert.equal(receiptChanged([one, other], []), undefined);
  assert.equal(receiptChanged([one, other], [oneLater, otherLater]), undefined);
  assert.equal(receiptChanged([one, other], [oneLater]), undefined);
});
