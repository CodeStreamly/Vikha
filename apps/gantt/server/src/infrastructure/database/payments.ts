// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The payments store in the database: the payments with their invoices, receipts and log, and the money settings they
 * are read with (`finance.ts`).
 *
 * @security whoever may save a payment - its words and values reach the database only as bound parameters, each write
 * names the workspace, and the id of a payment added is made here
 */
import { randomUUID } from 'node:crypto';
import { Serial, type DebtAction, type LogEntry, type PaymentOut } from '@vikha/domain';
import { sql, type Transaction } from 'kysely';
import type { Assignment, Opened, PaymentsStore, PaymentStep, TermsStep } from '../../application/ports.ts';
import { addedId, isAddedHere } from '../../domain/addingPayment.ts';
import type { ChangedProject } from '../../domain/changingProjects.ts';
import type { Imported } from '../../domain/importing.ts';
import { withFile } from '../../domain/planningRates.ts';
import type { KnownProject } from '../../domain/projects.ts';
import { REPORTING } from '../../domain/recording.ts';
import type { StandingStep } from '../../domain/standing.ts';
import type {
  NewPayment,
  StoredFinance,
  StoredPayment,
  StoredReceipt,
  StoredStep,
  StoredTerms,
} from '../../domain/stored.ts';
import { addRates, financeKept, holdMoney, replaceFinance, startFinance } from './finance.ts';
import { HeldRecords } from './heldRecords.ts';
import { OwnerStore } from './ownerStore.ts';
import { outColumns, questionColumns, termsColumns } from './paymentColumns.ts';
import { ACTIONS, writeStep } from './paymentLog.ts';
import { insertPayments, insertReceipts, paymentsOf } from './paymentRows.ts';
import { writeNaming } from './projects.ts';
import type { Db, In } from './queries.ts';
import type { Database } from './schema.ts';
import { changingKept } from './workspaceRow.ts';

/** The payments store in the database. */
export class DbPayments extends OwnerStore<StoredPayment> implements PaymentsStore {
  /** Payments own their invoices, receipts and log. */
  protected readonly owner = { key: 'payment', noun: 'payment', actions: ACTIONS } as const;

  /** The payments held, each with all it owns. */
  protected readonly held = new HeldRecords<StoredPayment>({
    own: 'payments',
    owned: [
      ['invoices', 'payment_id'],
      ['receipts', 'payment_id'],
      ['payment_log', 'payment_id'],
    ],
  });

  /**
   * The saves of the workspace's money, one at a time.
   *
   * @remarks
   * In the database they would wait for each other anyway, each with one of the server's few connections in hand: as many
   * as there are, and nobody of another workspace is served. Here only the first of them has one.
   */
  readonly #line = new Serial();

  /** The planning rates and since when there are payments; null before either. */
  finance(): Promise<StoredFinance | null> {
    return financeKept(this.in());
  }

  /**
   * Keep these rates beside those the workspace has, which stay, and tell that they changed; the settings then.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  keepRates(taken: StoredFinance): Promise<StoredFinance> {
    return this.#inTurn((at) => addRates(at, taken));
  }

  /** The payments with these ids. */
  protected read(db: Db, ids: readonly string[]): Promise<StoredPayment[]> {
    return paymentsOf(this.in(db), ids);
  }

  /** Payments are listed by the day the contract sets. */
  protected dayOf(payment: StoredPayment): string | null {
    return payment.dueByContract;
  }

  /** Replace the payment's receipts and log the change, in one transaction, when nobody changed it since it was opened. */
  keepReceipts(opened: Opened, received: readonly StoredReceipt[], step: PaymentStep): Promise<StoredPayment> {
    const { id } = opened;
    return this.#changing(opened, async (trx) => {
      await trx.deleteFrom('receipts').where('payment_id', '=', id).where('workspace_id', '=', this.scope).execute();
      await insertReceipts([trx, this.scope], [{ id, received: [...received] }]);
      return this.#stepped(trx, id, step);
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
    return this.#changing(opened, (trx) => this.#stepped(trx, opened.id, step));
  }

  /** Keep how the payment is taken out, or that it stands again, with the line of its log, when nobody changed it since. */
  keepOut(opened: Opened, out: PaymentOut | null, step: StandingStep): Promise<StoredPayment> {
    return this.#changing(opened, async (trx) => {
      await trx
        .updateTable('payments')
        .set(outColumns(out))
        .where('id', '=', opened.id)
        .where('workspace_id', '=', this.scope)
        .execute();
      return this.#stepped(trx, opened.id, step);
    });
  }

  /**
   * Keep a payment added by hand under an id of its own with the first line of its log, and these money settings when
   * the workspace has none, or since when it has payments when it had none, in one transaction.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  add(payment: NewPayment, starting: StoredFinance): Promise<StoredPayment> {
    const added = { ...payment, id: addedId(randomUUID()) };
    return this.#inTurn(async (at, trx) => {
      await startFinance(at, starting);
      await insertPayments([trx, this.scope], [added]);
      return this.#stepped(trx, added.id, added.log[0]);
    });
  }

  /**
   * Write in the turn of the workspace's money, in one transaction.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  #inTurn<T>(write: (at: In, trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return this.#inLine(async (trx) => {
      const at = this.in(trx);
      await holdMoney(at);
      return write(at, trx);
    });
  }

  /** Write in one transaction, which begins once every save asked before it is over. */
  #inLine<T>(write: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return this.#line.run(() => changingKept(this.in(), write));
  }

  /** Inside the transaction, the payment with these terms and the line of its log. */
  async #withTerms(trx: Transaction<Database>, id: string, { terms, step }: Assignment): Promise<StoredPayment> {
    await trx
      .updateTable('payments')
      .set({ ...termsColumns(terms), ...questionColumns(terms.question) })
      .where('id', '=', id)
      .where('workspace_id', '=', this.scope)
      .execute();
    return this.#stepped(trx, id, step);
  }

  /** Inside the transaction, the payment with this line added to its log. */
  async #stepped(trx: Transaction<Database>, id: string, step: StoredStep): Promise<StoredPayment> {
    await writeStep(this.in(trx), id, step);
    return this.kept(trx, id);
  }

  /**
   * Run the change in one transaction that holds the payment's row to its end, still at the version it was opened on.
   *
   * @throws RangeError when there is no such payment; ConflictError when it changed since; RefusedError when the
   * workspace is kept no more.
   */
  #changing(opened: Opened, change: (trx: Transaction<Database>) => Promise<StoredPayment>): Promise<StoredPayment> {
    return this.#inLine(async (trx) => {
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

  /**
   * Add the payments not held yet and the settings of the first file; returns the ids added.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  load({ payments, rates, paidShare }: Imported, since: string): Promise<string[]> {
    return this.#inTurn(async (at, trx) => {
      const { rows } = await sql<{ id: string }>`SELECT id FROM payments
        WHERE workspace_id = ${this.scope}`.execute(trx);
      const held = new Set(rows.map(({ id }) => id));
      const isFirstFile = rows.every(({ id }) => isAddedHere(id));
      const [given, kept] = [{ reporting: REPORTING, rates, rateSources: {}, paidShare, since }, await financeKept(at)];
      await (isFirstFile ? replaceFinance(at, withFile(given, kept)) : startFinance(at, given));
      const added = payments.filter(({ id }) => !held.has(id));
      await insertPayments([trx, this.scope], added);
      return added.map(({ id }) => id);
    });
  }
}
