// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Payments and procurements as our database keeps them, money as `Money`, and the same on the wire.
 *
 * @remarks
 * The chart's JSON carries amounts as numbers of major units (the design system's contract); the server keeps them in
 * whole minor units. A receipt's rate (dollars per unit) is a ratio, not money, and stays a number. Turning stored
 * into wire and back happens here only.
 */
import {
  major,
  moneyOf,
  type CostAction,
  type GanttCost,
  type GanttInvoice,
  type GanttReceipt,
  type LogEntry,
  type Money,
  type PaymentAction,
  type RateSource,
} from '@vikha/domain';

/** Money received on a payment, in its contract currency. */
export interface StoredReceipt {
  readonly date: string;
  readonly amount: Money;
  readonly invoice?: string | null;
  /** Absent: no rate applies (a dollar contract); null: one applies but is not known yet (the chart asks). */
  readonly rate?: number | null;
  readonly rateSource?: RateSource;
}

/** An invoice of a payment. */
export interface StoredInvoice {
  readonly number: string;
  readonly date: string;
  readonly amount: Money;
}

/**
 * A payment in our database: the chart's payment, plus what could not yet be placed.
 *
 * @remarks
 * `project` is the chart's project id, or null when no project of the plan matched at import (`label` keeps the name it
 * was filed under). `dueByContract` is null when there is no date by contract and no invoice date.
 */
export interface StoredPayment {
  readonly id: string;
  readonly project: string | null;
  readonly label: string;
  readonly title: string;
  readonly epic: string | null;
  readonly task: string | null;
  readonly amount: Money;
  readonly dueByContract: string | null;
  readonly termsDays: number;
  readonly trigger: 'before' | 'after';
  readonly invoices: readonly StoredInvoice[];
  readonly received: readonly StoredReceipt[];
  readonly log: readonly LogEntry<PaymentAction>[];
}

/** The planning rates and when the payments were imported, `2026-12-03T22:40`. */
export interface StoredFinance {
  readonly reporting: string;
  readonly rates: Readonly<Record<string, number>>;
  readonly paidShare: number;
  readonly since: string;
}

/** A procurement or a referral fee in our database; `id` null before the server gives it one. */
export interface StoredCost extends Omit<GanttCost, 'amount' | 'currency' | 'log'> {
  readonly amount: Money;
  readonly log: readonly LogEntry<CostAction>[];
}

/** A receipt as the chart reads it. */
export function receiptShown(receipt: StoredReceipt): GanttReceipt {
  const { amount, ...rest } = receipt;
  return { ...rest, amount: major(amount) };
}

/** A receipt the page sent, kept in the payment's currency. */
export function receiptKept(receipt: GanttReceipt, currency: string): StoredReceipt {
  const { amount, ...rest } = receipt;
  return { ...rest, amount: moneyOf(amount, currency) };
}

/** An invoice as the chart reads it. */
export function invoiceShown(invoice: StoredInvoice): GanttInvoice {
  return { number: invoice.number, date: invoice.date, amount: major(invoice.amount) };
}

/** A procurement as the chart reads it. */
export function costShown(cost: StoredCost): GanttCost {
  const { amount, log, ...rest } = cost;
  return { ...rest, amount: major(amount), currency: amount.currency, log: [...log] };
}

/** A procurement the window sent, its amount in its own currency. */
export function costKept(cost: GanttCost): StoredCost {
  const { amount, currency, ...rest } = cost;
  return { ...rest, amount: moneyOf(amount, currency) };
}
