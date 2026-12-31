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
import { major, moneyOf } from '@vikha/domain';
import type {
  CostAction,
  GanttCost,
  GanttInvoice,
  GanttReceipt,
  LogEntry,
  Money,
  OpenTerms,
  PaymentAction,
  PaymentBefore,
  PaymentLogEntry,
  PaymentOut,
  PaymentQuestion,
  PaymentTerms,
  RateOrigin,
  RateSource,
} from '@vikha/domain';
import { amountShown, type StoredAmount } from './storedAmount.ts';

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

/** The terms of a payment a person may change; `project` null while no project of the plan matched. */
export interface StoredTerms extends Omit<PaymentTerms, 'project' | 'amount' | 'currency' | keyof OpenTerms> {
  readonly project: string | null;
  readonly amount: StoredAmount;
  /** Absent while it is in no question whether the payment comes. */
  readonly question?: Readonly<PaymentQuestion>;
}

/** What a line of the log changed, as it was before: the terms, the question it answered, or the taking out it undid. */
export type StoredBefore =
  StoredTerms | { readonly question: Readonly<PaymentQuestion> } | { readonly out: Readonly<PaymentOut> };

/** The one receipt a step changed: as it was and as it became, null where there was none. */
export interface ChangedReceipt {
  readonly before: StoredReceipt | null;
  readonly after: StoredReceipt | null;
}

/** A line of a payment's log; `before`: what it had, on a line that changed the payment itself; `receipt`: the one it changed. */
export interface StoredStep extends LogEntry<PaymentAction> {
  readonly before?: StoredBefore;
  readonly receipt?: ChangedReceipt;
}

/**
 * A payment in our database: the chart's payment, plus what could not yet be placed.
 *
 * @remarks
 * `project` is the chart's project id, or null when no project of the plan matched at import (`label` keeps the name it
 * was filed under). `dueByContract` is null when there is no date by contract and no invoice date.
 */
export interface StoredPayment extends Readonly<StoredTerms> {
  readonly id: string;
  readonly label: string;
  readonly epic: string | null;
  readonly task: string | null;
  readonly trigger: 'before' | 'after';
  readonly invoices: readonly StoredInvoice[];
  readonly received: readonly StoredReceipt[];
  /** Absent while the payment is not taken out. */
  readonly out?: Readonly<PaymentOut>;
  readonly log: readonly StoredStep[];
}

/** A payment not kept yet, its log the one line that adds it: our database gives it its id. */
export interface NewPayment extends Omit<StoredPayment, 'id' | 'log'> {
  readonly log: readonly [StoredStep];
}

/** The planning rates, whose each taken from a source is, and since when there are payments. */
export interface StoredFinance {
  readonly reporting: string;
  readonly rates: Readonly<Record<string, number>>;
  /** Whose the rates taken from a source are; one a file or a person gave has no entry. */
  readonly rateSources: Readonly<Record<string, RateOrigin>>;
  readonly paidShare: number;
  /** When the first payment was imported or added, `2026-12-03T22:40`; null while there was none. */
  readonly since: string | null;
}

/** A procurement or a referral fee in our database; `id` null before the server gives it one. */
export interface StoredCost extends Omit<GanttCost, 'amount' | 'currency' | 'log'> {
  readonly amount: Money;
  readonly log: readonly LogEntry<CostAction>[];
}

/** The terms of a payment alone. */
export function termsOf({ project, title, amount, dueByContract, termsDays, question }: StoredTerms): StoredTerms {
  return { project, title, amount, dueByContract, termsDays, ...(question === undefined ? {} : { question }) };
}

/** The terms a line of a log keeps; none on one that changed none of them, or only answered the question. */
export function termsBefore({ before }: Pick<StoredStep, 'before'>): StoredTerms | null {
  return before !== undefined && 'title' in before ? before : null;
}

/** What the projects and the tasks a record is kept under are called by now. */
export interface CalledNow {
  readonly project: (kept: string | null) => string | null;
  readonly key: (kept: string) => string;
}

/** The payment, and the terms its log keeps, of the projects these ids stand for now, and of the tasks by their keys now. */
export function paymentMoved(payment: StoredPayment, { project: now, key }: CalledNow): StoredPayment {
  const log = payment.log.map((step) => {
    const before = termsBefore(step);
    return before === null ? step : { ...step, before: { ...before, project: now(before.project) } };
  });
  const { epic, task } = payment;
  const paidFor = { epic: epic === null ? null : key(epic), task: task === null ? null : key(task) };
  return { ...payment, ...paidFor, project: now(payment.project), log };
}

/**
 * The project ids records are kept under, as they are kept: those of these payments, the ones a payment had before a
 * change of its terms too, as its log is read by them, and these of the procurements.
 */
export function idsKeptUnder(payments: readonly StoredPayment[], bought: readonly string[]): ReadonlySet<string> {
  const terms = payments.flatMap(({ project, log }) => [
    { project },
    ...log.flatMap((step) => termsBefore(step) ?? []),
  ]);
  return new Set([...terms.flatMap(({ project }) => project ?? []), ...bought]);
}

/**
 * What a line changed as the chart reads it, at its place in the log; nothing for one from when the payment had no
 * project.
 *
 * @remarks
 * Terms say each of what may be left open, null for settled: the chart tells what a line changed by laying the later
 * lines' values over the payment, so one left out would read as what the payment says now. A line that only answered
 * the question holds the question alone, which is how the page knows it.
 */
function beforeShown(before: StoredBefore, step: number): PaymentBefore | null {
  if ('out' in before) return { ...before, step };
  if (!('title' in before)) return before;
  const { amount, project, question = null, ...rest } = before;
  if (project === null) return null;
  return { ...rest, project, amountWhy: null, awaitedSince: null, ...amountShown(amount), question, step };
}

/**
 * A line of a payment's log as the chart reads it, at its place in the log.
 *
 * @remarks
 * The page offers «Restore» on a line with `before` and hands its fields back with the payment, `step` among them, so
 * the save names the very line. A line from when the payment had no project carries none: there is nothing the chart
 * could draw it back to.
 */
export function stepShown({ before, receipt, ...entry }: StoredStep, step: number): PaymentLogEntry {
  const line = receipt === undefined ? entry : { ...entry, receipt: changeShown(receipt) };
  const was = before === undefined ? null : beforeShown(before, step);
  return was === null ? line : { ...line, before: was };
}

/** The receipt a line changed as the chart reads it, each side in the currency it was in. */
function changeShown({ before, after }: ChangedReceipt): NonNullable<PaymentLogEntry['receipt']> {
  const [was, became] = [before, after].map((receipt) =>
    receipt === null ? null : { ...receiptShown(receipt), currency: receipt.amount.currency },
  );
  return { before: was ?? null, after: became ?? null };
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

/**
 * The invoices of a payment as the chart reads them, each with an id of its own among them.
 *
 * @remarks
 * An invoice's id is its number, which is what a receipt is kept with, so a receipt names it. One with no number, or
 * with the number of one before it, goes by its place.
 *
 * @invariant the invoices of a payment are written once, when it is imported, so a place stays an invoice's own
 */
export function invoicesShown(invoices: readonly StoredInvoice[]): GanttInvoice[] {
  return invoices.map(({ number, date, amount }, at) => {
    const isNamed = number !== '' && invoices.findIndex((one) => one.number === number) === at;
    return {
      ...{ id: isNamed ? number : `#${String(at + 1)}`, number: number === '' ? null : number },
      ...{ date, amount: major(amount) },
    };
  });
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
