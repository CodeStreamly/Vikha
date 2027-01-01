// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Payments read from their rows with all they hold - invoices, receipts, log - and new ones written into them.
 */
import { decimal, moneyFromDecimal } from '@vikha/domain';
import type { Selectable, Transaction } from 'kysely';
import { z } from 'zod';
import type { StoredPayment } from '../../domain/stored.ts';
import { outColumns, outIn, questionColumns, questionIn, termsColumns, termsIn } from './paymentColumns.ts';
import { stepOf } from './paymentLog.ts';
import { ownedRows, ownersWithLog } from './ownerStore.ts';
import type { In, Scope } from './queries.ts';
import { receiptOf, receiptRow } from './rows.ts';
import type { Database, InvoicesTable, PaymentsTable, ReceiptsTable } from './schema.ts';

/** When a payment is due. */
const TRIGGER = z.enum(['before', 'after']);

/** The invoices and the receipts of payments. */
interface Parts {
  readonly invoices: Selectable<InvoicesTable>[];
  readonly receipts: Selectable<ReceiptsTable>[];
}

/** The invoices and receipts of the payments with these ids, in order. */
async function partsOf(at: In, ids: readonly string[]): Promise<Parts> {
  const invoices = await ownedRows<Selectable<InvoicesTable>>(at, { owner: 'payment', table: 'invoices' }, ids);
  const receipts = await ownedRows<Selectable<ReceiptsTable>>(at, { owner: 'payment', table: 'receipts' }, ids);
  return { invoices, receipts };
}

/** What tells a payment from the others and what it is paid for: its id, label, epic and task. */
type Heading = Pick<StoredPayment, 'id' | 'label' | 'epic' | 'task'>;

/** A payment's heading, from a row or a stored payment alike. */
function headingOf(p: Heading): Heading {
  return { id: p.id, label: p.label, epic: p.epic, task: p.task };
}

/** The payments. */
const PAYMENTS = { owner: 'payment', table: 'payments' } as const;

/** The payments with these ids, each with all it holds: its log is read before the rest (`ownersWithLog`). */
export async function paymentsOf(at: In, ids: readonly string[]): Promise<StoredPayment[]> {
  const [payments, log] = await ownersWithLog<Selectable<PaymentsTable>>(at, PAYMENTS, ids);
  const { invoices, receipts } = await partsOf(at, ids);
  return payments.map((p) => ({
    ...headingOf(p),
    ...{ ...termsIn(p), ...questionIn(p), ...outIn(p) },
    trigger: TRIGGER.parse(p.trigger),
    invoices: invoices
      .filter((i) => i.payment_id === p.id)
      .map((i) => ({ number: i.number, date: i.day, amount: moneyFromDecimal(i.amount, p.currency) })),
    received: receipts.filter((r) => r.payment_id === p.id).map((r) => receiptOf(r, p.currency)),
    log: log.filter((e) => e.owner === p.id).map(stepOf),
  }));
}

/** Write the receipts of the payments, each payment's in order, in one statement. */
export async function insertReceipts(
  [trx, scope]: [Transaction<Database>, Scope],
  payments: readonly Pick<StoredPayment, 'id' | 'received'>[],
): Promise<void> {
  const rows = payments.flatMap((p) => p.received.map((r, n) => ({ ...receiptRow(p.id, n, r), workspace_id: scope })));
  if (rows.length === 0) return;
  await trx.insertInto('receipts').values(rows).execute();
}

/**
 * Write new payments with their invoices and receipts: one statement per table, however many payments.
 *
 * @perf A statement per payment would make an import of a hundred payments three hundred queries.
 */
export async function insertPayments(
  [trx, scope]: [Transaction<Database>, Scope],
  added: readonly StoredPayment[],
): Promise<void> {
  if (added.length === 0) return;
  const payments = added.map((p) => ({
    ...headingOf(p),
    ...{ ...termsColumns(p), ...questionColumns(p.question), ...outColumns(p.out ?? null) },
    trigger: p.trigger,
    workspace_id: scope,
  }));
  await trx.insertInto('payments').values(payments).execute();
  const invoices = added.flatMap((p) =>
    p.invoices.map((i, n) => ({
      payment_id: p.id,
      position: n,
      number: i.number,
      day: i.date,
      amount: decimal(i.amount),
      workspace_id: scope,
    })),
  );
  if (invoices.length > 0) await trx.insertInto('invoices').values(invoices).execute();
  await insertReceipts([trx, scope], added);
}
