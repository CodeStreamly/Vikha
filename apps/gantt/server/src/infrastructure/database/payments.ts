// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The payments store in the database: the planning rates, the payments with their invoices, receipts and log.
 */
import { decimal, moneyFromDecimal } from '@vikha/domain';
import { sql, type Selectable, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Opened, PaymentStep, PaymentsStore } from '../../application/ports.ts';
import type { Imported } from '../../domain/importing.ts';
import { REPORTING } from '../../domain/recording.ts';
import type { StoredFinance, StoredPayment, StoredReceipt } from '../../domain/stored.ts';
import { minuteOf } from './connection.ts';
import { COPY_WORKSPACE, moneyColumns, ownedRows, OwnerStore, ownersWithLog, type Db } from './queries.ts';
import { entryOf, RATES, receiptColumns, receiptOf, receiptRow } from './rows.ts';
import type { Database, InvoicesTable, PaymentsTable, ReceiptsTable } from './schema.ts';

/** The actions of a payment's log. */
const ACTIONS = ['receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore'] as const;

/** A receipt a delete removed, as its log step keeps it: the receipts row's columns but the payment and the place. */
const REMOVED = z.object({
  day: z.string(),
  amount: z.string(),
  invoice: z.string().nullable(),
  rate: z.string().nullable(),
  rate_source: z.string().nullable(),
  rate_asked: z.boolean(),
});

/** When a payment is due. */
const TRIGGER = z.enum(['before', 'after']);

/** The invoices and the receipts of payments. */
interface Parts {
  readonly invoices: Selectable<InvoicesTable>[];
  readonly receipts: Selectable<ReceiptsTable>[];
}

/** The invoices and receipts of every payment, or of the one with this id, in order. */
async function partsOf(db: Db, id: string | null): Promise<Parts> {
  const invoices = await ownedRows<Selectable<InvoicesTable>>(db, { owner: 'payment', table: 'invoices' }, id);
  const receipts = await ownedRows<Selectable<ReceiptsTable>>(db, { owner: 'payment', table: 'receipts' }, id);
  return { invoices, receipts };
}

/** What names a payment: its id, project, label, title, epic and task. */
type Heading = Pick<StoredPayment, 'id' | 'project' | 'label' | 'title' | 'epic' | 'task'>;

/** A payment's heading, from a row or a stored payment alike. */
function headingOf(p: Heading): Heading {
  return { id: p.id, project: p.project, label: p.label, title: p.title, epic: p.epic, task: p.task };
}

/** The payments, by the day the contract sets. */
const PAYMENTS = { owner: 'payment', table: 'payments', order: 'due_by_contract' } as const;

/** Every payment, or the one with this id, with all it holds. */
async function paymentsOf(db: Db, id: string | null): Promise<StoredPayment[]> {
  const { invoices, receipts } = await partsOf(db, id);
  const [payments, log] = await ownersWithLog<Selectable<PaymentsTable>>(db, PAYMENTS, id);
  return payments.map((p) => ({
    ...headingOf(p),
    amount: moneyFromDecimal(p.amount, p.currency),
    dueByContract: p.due_by_contract,
    termsDays: p.terms_days,
    trigger: TRIGGER.parse(p.trigger),
    invoices: invoices
      .filter((i) => i.payment_id === p.id)
      .map((i) => ({ number: i.number, date: i.day, amount: moneyFromDecimal(i.amount, p.currency) })),
    received: receipts.filter((r) => r.payment_id === p.id).map((r) => receiptOf(r, p.currency)),
    log: log.filter((e) => e.owner === p.id).map((e) => entryOf(e, ACTIONS)),
  }));
}

/** Write a payment's receipts in order. */
async function insertReceipts(
  trx: Transaction<Database>,
  id: string,
  received: readonly StoredReceipt[],
): Promise<void> {
  if (received.length === 0) return;
  await trx
    .insertInto('receipts')
    .values(received.map((r, n) => ({ ...receiptRow(id, n, r), workspace_id: COPY_WORKSPACE })))
    .execute();
}

/** Write a new payment with its invoices and receipts. */
async function insertPayment(trx: Transaction<Database>, p: StoredPayment): Promise<void> {
  await trx
    .insertInto('payments')
    .values({
      ...headingOf(p),
      ...moneyColumns(p.amount),
      due_by_contract: p.dueByContract,
      terms_days: p.termsDays,
      trigger: p.trigger,
      workspace_id: COPY_WORKSPACE,
    })
    .execute();
  if (p.invoices.length > 0) {
    const rows = p.invoices.map((i, n) => ({
      payment_id: p.id,
      position: n,
      number: i.number,
      day: i.date,
      amount: decimal(i.amount),
      workspace_id: COPY_WORKSPACE,
    }));
    await trx.insertInto('invoices').values(rows).execute();
  }
  await insertReceipts(trx, p.id, p.received);
}

/** Keep on the payment's last log step, just written under its lock, the receipt that step removed. */
async function keepRemoved(trx: Transaction<Database>, id: string, removed: StoredReceipt): Promise<void> {
  await sql`UPDATE payment_log SET removed = ${JSON.stringify(receiptColumns(removed))}::jsonb
    WHERE id = (SELECT max(id) FROM payment_log WHERE payment_id = ${id})`.execute(trx);
}

/** The payments store in the database. */
export class DbPayments extends OwnerStore<StoredPayment> implements PaymentsStore {
  /** Payments own their invoices, receipts and log. */
  protected readonly owner = { key: 'payment', noun: 'payment', actions: ACTIONS } as const;

  /** The planning rates and when the payments were imported; null before the import. */
  async finance(): Promise<StoredFinance | null> {
    const row = await this.db.selectFrom('finance').selectAll().where('id', '=', 1).executeTakeFirst();
    if (row === undefined) return null;
    return {
      reporting: row.reporting,
      rates: RATES.parse(row.rates),
      paidShare: Number(row.paid_share),
      since: minuteOf(row.since),
    };
  }

  /** Every payment, or the one with this id. */
  protected read(db: Db, id: string | null): Promise<StoredPayment[]> {
    return paymentsOf(db, id);
  }

  /** Replace the payment's receipts and log the change, in one transaction, when nobody changed it since it was opened. */
  keepReceipts(opened: Opened, received: readonly StoredReceipt[], step: PaymentStep): Promise<StoredPayment> {
    const { id } = opened;
    const { removed, ...entry } = step;
    return this.db.transaction().execute(async (trx) => {
      const held = await trx.selectFrom('payments').select('id').where('id', '=', id).forUpdate().executeTakeFirst();
      if (held === undefined) throw new RangeError(`no payment ${id}`);
      await this.unchanged(trx, opened);
      await trx.deleteFrom('receipts').where('payment_id', '=', id).execute();
      await insertReceipts(trx, id, received);
      const kept = await this.logged(trx, id, entry);
      if (removed !== undefined) await keepRemoved(trx, id, removed);
      return kept;
    });
  }

  /** The receipt each step of the payment's log removed, in the log's order; null on a step that removed none. */
  async removed(id: string): Promise<(StoredReceipt | null)[]> {
    const rows = await sql<{ removed: unknown; currency: string }>`SELECT l.removed, p.currency
      FROM payment_log l JOIN payments p ON p.id = l.payment_id WHERE l.payment_id = ${id}
      ORDER BY l.at, l.id`.execute(this.db);
    return rows.rows.map((r) => {
      if (r.removed === null) return null;
      return receiptOf({ ...REMOVED.parse(r.removed), payment_id: id }, r.currency);
    });
  }

  /** Add the payments not held yet and, the first time, the planning rates; returns the ids added. */
  load(imported: Imported, since: string): Promise<string[]> {
    return this.db.transaction().execute(async (trx) => {
      await sql`LOCK TABLE finance, payments IN EXCLUSIVE MODE`.execute(trx);
      const held = new Set((await trx.selectFrom('payments').select('id').execute()).map((r) => r.id));
      await trx
        .insertInto('finance')
        .values({
          id: 1,
          reporting: REPORTING,
          rates: JSON.stringify(imported.rates),
          paid_share: imported.paidShare,
          since,
          workspace_id: COPY_WORKSPACE,
        })
        .onConflict((c) => c.column('id').doNothing())
        .execute();
      const added = imported.payments.filter((p) => !held.has(p.id));
      for (const p of added) await insertPayment(trx, p);
      return added.map((p) => p.id);
    });
  }
}
