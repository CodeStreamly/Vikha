// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of payments need from outside: the payments kept, with their receipts, their terms and their log. */
import type { DebtAction, LogEntry, PaymentOut, ReceiptAction, TermsAction } from '@vikha/domain';
import type { ChangedProject } from '../domain/changingProjects.ts';
import type { Imported } from '../domain/importing.ts';
import type { KnownProject } from '../domain/projects.ts';
import type { StandingStep } from '../domain/standing.ts';
import type {
  ChangedReceipt,
  NewPayment,
  StoredBefore,
  StoredFinance,
  StoredPayment,
  StoredReceipt,
  StoredTerms,
} from '../domain/stored.ts';

/** The record a save was opened on: its id and its version then (the length of its log). */
export interface Opened {
  readonly id: string;
  readonly seen: number;
}

/** A step that recorded a payment's receipts: the entry and the one receipt it changed. */
export type PaymentStep = LogEntry<ReceiptAction> & { readonly receipt?: ChangedReceipt };

/** A step that changed a payment's own terms: the entry and the terms before it, or the question it alone answered. */
export type TermsStep = LogEntry<TermsAction> & { readonly before: StoredBefore };

/** What an assignment keeps of its payment: the terms and the line of its log. */
export interface Assignment {
  readonly terms: StoredTerms;
  readonly step: TermsStep;
}

/** Payments in our database: the master of amounts and money received. */
export interface PaymentsStore {
  /** The planning rates and since when there are payments; null before either. */
  finance(): Promise<StoredFinance | null>;
  /**
   * Keep the rates taken from a source beside those there are, in one statement in which one there already wins, with
   * whose it is; answers the settings as they are then.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  keepRates(taken: StoredFinance): Promise<StoredFinance>;
  /** Every payment. */
  all(): Promise<StoredPayment[]>;
  /** One payment, or null. */
  get(id: string): Promise<StoredPayment | null>;
  /**
   * Replace the payment's receipts and add the entry to its log, in one transaction.
   *
   * @throws ConflictError when the payment is no longer at the version the save was opened on.
   */
  keepReceipts(opened: Opened, received: readonly StoredReceipt[], step: PaymentStep): Promise<StoredPayment>;
  /**
   * Replace the payment's own terms and add the entry, with the terms before it, to its log, in one transaction.
   *
   * @throws ConflictError when the payment is no longer at the version the save was opened on.
   */
  keepTerms(opened: Opened, terms: StoredTerms, step: TermsStep): Promise<StoredPayment>;
  /**
   * Keep an assignment as `keepTerms` does and, in the same transaction, the project as `naming` makes it of those
   * kept, read again after any other change, with the line of its history; null leaves the projects as they are.
   *
   * @throws ConflictError as `keepTerms` does; whatever `naming` throws. Then neither is kept.
   */
  keepAssigned(
    opened: Opened,
    assignment: Assignment,
    naming: (known: readonly KnownProject[]) => ChangedProject | null,
  ): Promise<StoredPayment>;
  /**
   * Add to the payment's log what was said of its money, and change nothing else of it.
   *
   * @throws ConflictError when the payment is no longer at the version the save was opened on.
   */
  keepSaid(opened: Opened, step: LogEntry<DebtAction>): Promise<StoredPayment>;
  /**
   * Keep a payment added by hand with the first line of its log, under an id made for it, unique in the workspace; and
   * these money settings when it has none yet.
   */
  add(payment: NewPayment, starting: StoredFinance): Promise<StoredPayment>;
  /**
   * Keep how the payment is taken out, or that it is back, and add the entry to its log, in one transaction.
   *
   * @throws ConflictError when the payment is no longer at the version the save was opened on.
   */
  keepOut(opened: Opened, out: PaymentOut | null, step: StandingStep): Promise<StoredPayment>;
  /**
   * Add the imported payments not held yet (by id) and the money settings of the first file; returns the ids added.
   *
   * @remarks
   * The first file is one that comes where none of its kind did: over payments added by hand alone, or none.
   */
  load(imported: Imported, since: string): Promise<string[]>;
}
