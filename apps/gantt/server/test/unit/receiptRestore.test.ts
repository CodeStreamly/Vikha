// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The «Undo» of a receipt's delete: it comes back as it was, once, only by a person of the plan, and only the receipt
 * the delete removed, when the delete's line of the history kept it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { deletedReceipt, paymentsService, receiptChange } from '../moneyServices.ts';
import { loadedPayments } from '../support.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

test('a deleted receipt is restored as it was, and the log shows the delete and the restore with who', async () => {
  const [money, , before] = await deletedReceipt();
  assert.equal(before.length, 1);
  const back = await money.save(
    { id: 'PL-1', seen: 0, rights: OWNERS_RIGHTS },
    before,
    receiptChange('receipt.restore', 'pm-1'),
  );
  assert.deepEqual(back.received, before);
  assert.deepEqual(
    back.log?.map((e) => [e.action, e.by, e.comment]),
    [
      ['receipt.delete', 'dev-1', 'sent twice by the bank'],
      ['receipt.restore', 'pm-1', ''],
    ],
  );
});

test('a receipt restored twice, or never deleted, is refused with why', async () => {
  const [money, , before] = await deletedReceipt();
  await money.save({ id: 'PL-1', seen: 0, rights: OWNERS_RIGHTS }, before, receiptChange('receipt.restore'));
  await assert.rejects(
    money.save({ id: 'PL-1', seen: 0, rights: OWNERS_RIGHTS }, before, receiptChange('receipt.restore')),
    new RefusedError('This receipt was already restored.'),
  );
  const [fresh] = paymentsService(await loadedPayments());
  const more = [...before, { ...before[0], date: '2026-12-01', amount: 5, rate: 1.1, rateSource: 'manual' as const }];
  await assert.rejects(
    fresh.save({ id: 'PL-1', seen: 0, rights: OWNERS_RIGHTS }, more, receiptChange('receipt.restore')),
    new RefusedError('This receipt was not deleted: there is nothing to restore.'),
  );
});

test('a restore by someone not of the plan, or of another receipt than the deleted one, is refused', async () => {
  const [money, store, before] = await deletedReceipt();
  await assert.rejects(
    money.save({ id: 'PL-1', seen: 0, rights: OWNERS_RIGHTS }, before, receiptChange('receipt.restore', 'stranger')),
    new RefusedError('who enters it is not a person of the plan'),
  );
  const other = before.map((r) => ({ ...r, amount: r.amount + 1 }));
  await assert.rejects(
    money.save({ id: 'PL-1', seen: 0, rights: OWNERS_RIGHTS }, other, receiptChange('receipt.restore')),
    new RefusedError('The receipts sent are not the ones from before the delete. Reload the page.'),
  );
  assert.deepEqual((await store.get('PL-1'))?.received, []);
});

test('a delete that changed another receipt too keeps none in its line, and its «Undo» is refused', async () => {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  const paid = { date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' } as const;
  const fee = { date: '2026-12-01', amount: 5, rate: 1.1, rateSource: 'manual' } as const;
  await money.save({ id: 'PL-1', seen: 0, rights: OWNERS_RIGHTS }, [fee, paid], receiptChange('receipt.add'));
  const left = [{ ...fee, amount: 6 }];
  const after = await money.save({ id: 'PL-1', seen: 1, rights: OWNERS_RIGHTS }, left, receiptChange('receipt.delete'));
  await assert.rejects(
    money.save({ id: 'PL-1', seen: 1, rights: OWNERS_RIGHTS }, [fee, paid], receiptChange('receipt.restore')),
    new RefusedError('The deleted receipt was not kept: enter it again.'),
  );
  const kept = await store.get('PL-1');
  assert.deepEqual(
    [after.received, kept?.log.map((line) => [line.action, line.receipt === undefined])],
    [
      left,
      [
        ['receipt.add', false],
        ['receipt.delete', true],
      ],
    ],
  );
});
