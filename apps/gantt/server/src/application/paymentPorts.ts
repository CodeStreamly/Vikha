// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of payments need from outside: the payments kept, with their receipts, their terms and their log. */
import type { DebtAction, LogEntry, ReceiptAction, TermsAction } from '@vikha/domain';
import type { ChangedProject } from '../domain/changingProjects.ts';
import type { Imported } from '../domain/importing.ts';
import type { KnownProject } from '../domain/projects.ts';
import type { StoredFinance, StoredPayment, StoredReceipt, StoredTerms } from '../domain/stored.ts';

/** The record a save was opened on: its id and its version then (the length of its log). */
export interface Opened {
  readonly id: string;
  readonly seen: number;
}

/** A step that recorded a payment's receipts: the entry and, on a receipt.delete, the receipt it removed. */
export type PaymentStep = LogEntry<ReceiptAction> & { readonly removed?: StoredReceipt };

/** A step that changed a payment's own terms: the entry and the terms the payment had before it. */
export type TermsStep = LogEntry<TermsAction> & { readonly before: StoredTerms };

/** What an assignment keeps of its payment: the terms and the line of its log. */
export interface Assignment {
  readonly terms: StoredTerms;
  readonly step: TermsStep;
}

/** Payments in our database: the master of amounts and money received. */
export interface PaymentsStore {
  /** Planning rates and when the payments were imported; null before the import. */
  finance(): Promise<StoredFinance | null>;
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
  /** The receipt each step of the payment's log removed, in the log's order: null on a step that removed none. */
  removed(id: string): Promise<(StoredReceipt | null)[]>;
  /** Add the imported payments not held yet (by id) and, the first time, the planning rates; returns the ids added. */
  load(imported: Imported, since: string): Promise<string[]>;
}
