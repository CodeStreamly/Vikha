// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The payments store in the database: the planning rates, the payments with their invoices, receipts and log.
 */
import { decimal, moneyFromDecimal, type DebtAction, type LogEntry } from '@vikha/domain';
import { sql, type Selectable, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Assignment, Opened, PaymentsStore, PaymentStep, TermsStep } from '../../application/ports.ts';
import type { ChangedProject } from '../../domain/changingProjects.ts';
import type { Imported } from '../../domain/importing.ts';
import type { KnownProject } from '../../domain/projects.ts';
import { REPORTING } from '../../domain/recording.ts';
import type { StoredFinance, StoredPayment, StoredReceipt, StoredTerms } from '../../domain/stored.ts';
import { changing } from './changes.ts';
import { minuteOf } from './connection.ts';
import { ACTIONS, keepRemoved, removedOn, stepOf, termsColumns, writeTermsStep } from './paymentLog.ts';
import { writeNaming } from './projects.ts';
import { ownedRows, OwnerStore, ownersWithLog, withinWorkspace, type Db, type In, type Scope } from './queries.ts';
import { RATES, receiptOf, receiptRow } from './rows.ts';
import type { Database, InvoicesTable, PaymentsTable, ReceiptsTable } from './schema.ts';

/** When a payment is due. */
const TRIGGER = z.enum(['before', 'after']);

/** The invoices and the receipts of payments. */
interface Parts {
  readonly invoices: Selectable<InvoicesTable>[];
  readonly receipts: Selectable<ReceiptsTable>[];
}

/** The invoices and receipts of every payment, or of the one with this id, in order. */
async function partsOf(at: In, id: string | null): Promise<Parts> {
  const invoices = await ownedRows<Selectable<InvoicesTable>>(at, { owner: 'payment', table: 'invoices' }, id);
  const receipts = await ownedRows<Selectable<ReceiptsTable>>(at, { owner: 'payment', table: 'receipts' }, id);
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
async function paymentsOf(at: In, id: string | null): Promise<StoredPayment[]> {
  const { invoices, receipts } = await partsOf(at, id);
  const [payments, log] = await ownersWithLog<Selectable<PaymentsTable>>(at, PAYMENTS, id);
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
    log: log.filter((e) => e.owner === p.id).map(stepOf),
  }));
}

/** Write the receipts of the payments, each payment's in order, in one statement. */
async function insertReceipts(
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
async function insertPayments(
  [trx, scope]: [Transaction<Database>, Scope],
  added: readonly StoredPayment[],
): Promise<void> {
  if (added.length === 0) return;
  const payments = added.map((p) => ({
    ...headingOf(p),
    ...termsColumns(p),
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

/** The payments store in the database. */
export class DbPayments extends OwnerStore<StoredPayment> implements PaymentsStore {
  /** Payments own their invoices, receipts and log. */
  protected readonly owner = { key: 'payment', noun: 'payment', actions: ACTIONS } as const;

  /** The planning rates and when the payments were imported; null before the import. */
  async finance(): Promise<StoredFinance | null> {
    const row = await this.db
      .selectFrom('finance')
      .selectAll()
      .where('id', '=', 1)
      .where('workspace_id', '=', this.scope)
      .executeTakeFirst();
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
    return paymentsOf(this.in(db), id);
  }

  /** Replace the payment's receipts and log the change, in one transaction, when nobody changed it since it was opened. */
  keepReceipts(opened: Opened, received: readonly StoredReceipt[], step: PaymentStep): Promise<StoredPayment> {
    const { id } = opened;
    const { removed, ...entry } = step;
    return this.#changing(opened, async (trx) => {
      await trx.deleteFrom('receipts').where('payment_id', '=', id).where('workspace_id', '=', this.scope).execute();
      await insertReceipts([trx, this.scope], [{ id, received: [...received] }]);
      const kept = await this.logged(trx, id, entry);
      if (removed !== undefined) await keepRemoved(this.in(trx), id, removed);
      return kept;
    });
  }

  /** Replace the payment's own terms and log the change with those before it, in one transaction, when nobody changed it since. */
  keepTerms(opened: Opened, terms: StoredTerms, step: TermsStep): Promise<StoredPayment> {
    return this.#changing(opened, (trx) => this.#withTerms(trx, opened.id, { terms, step }));
  }

  /** Keep the assignment as `keepTerms` does, and the project `naming` makes with its line, in one transaction. */
  keepAssigned(
    opened: Opened,
    assignment: Assignment,
    naming: (known: readonly KnownProject[]) => ChangedProject | null,
  ): Promise<StoredPayment> {
    return this.#changing(opened, async (trx) => {
      await writeNaming(this.in(trx), naming);
      return this.#withTerms(trx, opened.id, assignment);
    });
  }

  /** Log what was said of the payment's money, when nobody changed it since it was opened. */
  keepSaid(opened: Opened, step: LogEntry<DebtAction>): Promise<StoredPayment> {
    return this.#changing(opened, (trx) => this.logged(trx, opened.id, step));
  }

  /** Inside the transaction, the payment with these terms and the line of its log. */
  async #withTerms(trx: Transaction<Database>, id: string, { terms, step }: Assignment): Promise<StoredPayment> {
    await trx
      .updateTable('payments')
      .set(termsColumns(terms))
      .where('id', '=', id)
      .where('workspace_id', '=', this.scope)
      .execute();
    await writeTermsStep(this.in(trx), id, step);
    return this.kept(trx, id);
  }

  /**
   * Run the change in one transaction that holds the payment's row to its end, still at the version it was opened on.
   *
   * @throws RangeError when there is no such payment; ConflictError when it changed since.
   */
  #changing(opened: Opened, change: (trx: Transaction<Database>) => Promise<StoredPayment>): Promise<StoredPayment> {
    return changing(this.in(), async (trx) => {
      const held = await trx
        .selectFrom('payments')
        .select('id')
        .where('id', '=', opened.id)
        .where('workspace_id', '=', this.scope)
        .forUpdate()
        .executeTakeFirst();
      if (held === undefined) throw new RangeError(`no payment ${opened.id}`);
      await this.unchanged(trx, opened);
      return change(trx);
    });
  }

  /** The receipt each step of the payment's log removed, in the log's order; null on a step that removed none. */
  removed(id: string): Promise<(StoredReceipt | null)[]> {
    return removedOn(this.in(), id);
  }

  /**
   * Add the payments not held yet and, the first time, the planning rates; returns the ids added.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  load(imported: Imported, since: string): Promise<string[]> {
    return withinWorkspace(this.#loaded(imported, since));
  }

  /** Add the payments not held yet and, the first time, the planning rates, in one transaction; the ids added. */
  #loaded(imported: Imported, since: string): Promise<string[]> {
    return changing(this.in(), async (trx) => {
      await sql`LOCK TABLE finance, payments IN EXCLUSIVE MODE`.execute(trx);
      const ids = await sql<{ id: string }>`SELECT id FROM payments
        WHERE workspace_id = ${this.scope}`.execute(trx);
      const held = new Set(ids.rows.map((r) => r.id));
      await trx
        .insertInto('finance')
        .values({
          id: 1,
          reporting: REPORTING,
          rates: JSON.stringify(imported.rates),
          paid_share: imported.paidShare,
          since,
          workspace_id: this.scope,
        })
        .onConflict((c) => c.columns(['workspace_id', 'id']).doNothing())
        .execute();
      const added = imported.payments.filter((p) => !held.has(p.id));
      await insertPayments([trx, this.scope], added);
      return added.map((p) => p.id);
    });
  }
}
