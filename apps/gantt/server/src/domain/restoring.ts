// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Bringing back a deleted receipt or procurement: the «Undo» on the note that follows a delete.
 *
 * @remarks
 * The page sends the record as it was before the delete, so the version it carries (the length of its log then) is
 * one step short of the log kept. A restore is taken only when that one step is the delete: nothing deleted, a
 * restore already made, or any other change since, are refused with what happened. What comes back is what the
 * database kept of the deleted one, never only what the page says it was.
 */
import { decimal, type LogEntry, type ReceiptAction, type RoleAct } from '@vikha/domain';
import { unchangedSince } from './conflict.ts';
import { byText } from './days.ts';
import { RefusedError } from './recording.ts';
import type { ChangedReceipt, StoredReceipt } from './stored.ts';

/** The actions of a record's log a restore is checked against, and the word its refusals name it by. */
interface Steps {
  readonly deleted: string;
  readonly restored: string;
  readonly noun: string;
}

/** A receipt's steps. */
export const RECEIPT_STEPS: Steps = { deleted: 'receipt.delete', restored: 'receipt.restore', noun: 'receipt' };

/** A procurement's steps. */
export const COST_STEPS: Steps = { deleted: 'cost.delete', restored: 'cost.restore', noun: 'procurement' };

/**
 * Refuse a restore sent on version `seen` of a record whose log is `log`, unless the one step since is its delete.
 *
 * @throws RefusedError when it was already restored or was not deleted; ConflictError when it changed after the delete.
 */
export function restorable(log: readonly LogEntry<string>[], seen: number, steps: Steps): void {
  const since = log.slice(seen);
  if (since.some((e) => e.action === steps.restored)) {
    throw new RefusedError(`This ${steps.noun} was already restored.`);
  }
  if (since[0]?.action !== steps.deleted) {
    throw new RefusedError(`This ${steps.noun} was not deleted: there is nothing to restore.`);
  }
  unchangedSince(log, seen + 1, steps.noun);
}

/**
 * Refuse a save of a payment's receipts sent on version `seen` when the log is no longer there; a restore is
 * checked as one (`restorable`).
 *
 * @throws ConflictError or RefusedError with what happened since.
 */
export function receiptsUnchanged(log: readonly LogEntry<string>[], seen: number, action: string): void {
  if (action === RECEIPT_STEPS.restored) restorable(log, seen, RECEIPT_STEPS);
  else unchangedSince(log, seen, 'payment');
}

/**
 * What tells two receipts apart: the day, the amount, the invoice and the rate with its source.
 *
 * @remarks
 * JSON leaves out a field whose value is undefined, so a receipt with no rate differs from one whose rate is null.
 */
function keyOf(receipt: StoredReceipt): string {
  const { date, amount, invoice, rate, rateSource } = receipt;
  return JSON.stringify({ date, amount: decimal(amount), invoice: invoice ?? null, rate, rateSource });
}

/** The receipts' keys in one order, so two lists holding the same receipts compare equal. */
function keysOf(receipts: readonly StoredReceipt[]): string {
  return JSON.stringify(receipts.map(keyOf).sort(byText));
}

/** The receipts of `these` that `others` do not hold, a twin counted once. */
function missingIn(others: readonly StoredReceipt[], these: readonly StoredReceipt[]): StoredReceipt[] {
  const left = others.map(keyOf);
  return these.filter((receipt) => {
    const at = left.indexOf(keyOf(receipt));
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

/** The one receipt that differs between the payment's receipts before a change and after it; none when more do, or none does. */
export function receiptChanged(
  before: readonly StoredReceipt[],
  after: readonly StoredReceipt[],
): ChangedReceipt | undefined {
  const [gone, added] = [missingIn(after, before), missingIn(before, after)];
  if (gone.length > 1 || added.length > 1 || gone.length + added.length === 0) return undefined;
  return { before: gone[0] ?? null, after: added[0] ?? null };
}

/** What each action does to a payment's receipts, and how many of those it had are no more as they were after it. */
const DONE: Readonly<Record<ReceiptAction, readonly [act: RoleAct, gone: number]>> = {
  'receipt.add': ['create', 0],
  'receipt.edit': ['change', 1],
  'receipt.delete': ['delete', 1],
  'receipt.restore': ['create', 0],
};

/**
 * What a save of receipts takes the right to: what its action says, and to change them when more of those the payment
 * had are no more as they were than that action touches.
 */
export function actsOnReceipts(
  action: ReceiptAction,
  before: readonly StoredReceipt[] = [],
  after: readonly StoredReceipt[] = [],
): RoleAct[] {
  const [act, gone] = DONE[action];
  return missingIn(after, before).length > gone ? [act, 'change'] : [act];
}

/**
 * The receipts to keep for a restore: the ones held now and the one the delete removed, by day.
 *
 * @throws RefusedError when the deleted receipt was not kept, or the receipts sent are not exactly those.
 */
export function restoredReceipts(
  held: readonly StoredReceipt[],
  sent: readonly StoredReceipt[],
  removed: StoredReceipt | null,
): StoredReceipt[] {
  if (removed === null) throw new RefusedError('The deleted receipt was not kept: enter it again.');
  const back = [...held, removed];
  if (keysOf(sent) !== keysOf(back)) {
    throw new RefusedError('The receipts sent are not the ones from before the delete. Reload the page.');
  }
  return back.sort((a, b) => byText(a.date, b.date));
}
