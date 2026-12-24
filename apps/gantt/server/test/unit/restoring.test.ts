// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Bringing back a deleted receipt or procurement: a restore is taken only right after its delete, and brings back
 * exactly what the delete removed.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import { ConflictError } from '../../src/domain/conflict.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import {
  COST_STEPS,
  RECEIPT_STEPS,
  receiptChanged,
  receiptsUnchanged,
  restorable,
  restoredReceipts,
} from '../../src/domain/restoring.ts';
import { makeInvoicedReceipt, makeLogEntry, makeReceipt } from '../factories.ts';

/** A log of these actions, one entry each. */
function logOf(...actions: string[]): ReturnType<typeof makeLogEntry<string>>[] {
  return actions.map((action) => makeLogEntry(action, { summary: action }));
}

test.each([
  ['the delete is the one step since', logOf('cost.add', 'cost.delete'), 1, null],
  [
    'nothing since',
    logOf('cost.add'),
    1,
    new RefusedError('This procurement was not deleted: there is nothing to restore.'),
  ],
  [
    'an edit since, no delete',
    logOf('cost.add', 'cost.edit'),
    1,
    new RefusedError('This procurement was not deleted: there is nothing to restore.'),
  ],
  [
    'a version past the log',
    logOf('cost.add'),
    3,
    new RefusedError('This procurement was not deleted: there is nothing to restore.'),
  ],
  [
    'restored already',
    logOf('cost.add', 'cost.delete', 'cost.restore'),
    1,
    new RefusedError('This procurement was already restored.'),
  ],
  [
    'restored and deleted again',
    logOf('cost.add', 'cost.delete', 'cost.restore', 'cost.delete'),
    1,
    new RefusedError('This procurement was already restored.'),
  ],
  [
    'changed after the delete',
    logOf('cost.add', 'cost.delete', 'cost.edit'),
    1,
    new ConflictError(
      'This procurement changed since you opened it: 2026-12-03T14:05 dev-1. ' +
        'Reload the page and enter your change again.',
    ),
  ],
] as const)('a restore when %s', (_case, log, seen, refusal) => {
  const restore = (): void => {
    restorable(log, seen, COST_STEPS);
  };
  if (refusal === null) assert.doesNotThrow(restore);
  else assert.throws(restore, refusal);
});

test('a receipt is restored only after a receipt.delete, and named a receipt', () => {
  assert.doesNotThrow(() => {
    restorable(logOf('receipt.add', 'receipt.delete'), 1, RECEIPT_STEPS);
  });
  assert.throws(() => {
    restorable(logOf('receipt.add', 'cost.delete'), 1, RECEIPT_STEPS);
  }, new RefusedError('This receipt was not deleted: there is nothing to restore.'));
});

test('a save of receipts is checked against the version sent; a restore as a restore', () => {
  const log = logOf('receipt.add', 'receipt.delete');
  assert.doesNotThrow(() => {
    receiptsUnchanged(log, 2, 'receipt.add');
  });
  assert.doesNotThrow(() => {
    receiptsUnchanged(log, 1, 'receipt.restore');
  });
  assert.throws(() => {
    receiptsUnchanged(log, 1, 'receipt.add');
  }, ConflictError);
  assert.throws(() => {
    receiptsUnchanged(log, 2, 'receipt.restore');
  }, RefusedError);
});

test('the receipt a change is of is the one no longer held, the new one, or both; a twin is counted once', () => {
  const twin = makeReceipt();
  const other = makeInvoicedReceipt();
  assert.deepEqual(receiptChanged([twin, other, twin], [twin, other]), { before: twin, after: null });
  assert.deepEqual(receiptChanged([twin], [other, twin, twin]), undefined);
  assert.deepEqual(receiptChanged([twin], [twin, twin]), { before: null, after: twin });
  assert.deepEqual(receiptChanged([twin, other], [twin, twin]), { before: other, after: twin });
});

test('an invoice given as null is the same receipt as one with none; a rate asked for is not one with no rate', () => {
  const plain = makeReceipt({ invoice: null });
  assert.equal(receiptChanged([plain], [makeReceipt()]), undefined);
  const dollars = { date: '2026-12-01', amount: moneyOf(50, 'USD') };
  const asked = { ...dollars, rate: null };
  assert.deepEqual(receiptChanged([asked], [dollars]), { before: asked, after: dollars });
});

test('a restore brings back the kept receipt beside the ones held, by day', () => {
  const held = [makeInvoicedReceipt()];
  const kept = makeReceipt();
  assert.deepEqual(restoredReceipts(held, [held[0] ?? kept, kept], kept), [kept, ...held]);
  assert.deepEqual(restoredReceipts(held, [kept, held[0] ?? kept], kept), [kept, ...held]);
});

test.each([
  ['the deleted receipt was not kept', [makeReceipt()], null, 'The deleted receipt was not kept: enter it again.'],
  [
    'another amount is sent',
    [makeReceipt({ amount: moneyOf(999, 'EUR') })],
    makeReceipt(),
    'The receipts sent are not the ones from before the delete. Reload the page.',
  ],
  [
    'one more is sent',
    [makeReceipt(), makeInvoicedReceipt()],
    makeReceipt(),
    'The receipts sent are not the ones from before the delete. Reload the page.',
  ],
] as const)('a restore is refused when %s', (_case, sent, removed, reason) => {
  assert.throws(() => {
    restoredReceipts([], sent, removed);
  }, new RefusedError(reason));
});
