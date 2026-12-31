// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing a payment: the save of its windows and the official rate the receipt form prefills (GanttApp's onPaymentSave and getRate).
 *
 * @remarks
 * The page adds a payment, records money received, changes the payment's own terms, takes it out and puts it back; its
 * invoices come from the contracts. All of it is kept in our database, never in the task source.
 */
import type { IsoDate } from '@vikha/domain';
import type { PaymentChange, GanttPayment as WindowPayment } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter, PaymentsStore } from './ports.ts';

/** Why an invoice written down, corrected or removed in a payment's window is not saved. */
const NO_INVOICES = 'Vikha does not keep changes of an invoice yet';

/** Why a payment's days to pay are not saved while they are working ones, or no number of its own. */
const NOT_THESE_DAYS = 'Vikha keeps a payment’s days to pay only as its own number of calendar days so far';

/** The steps that say nothing of a payment's days to pay: one added has none of its own, and is due by its contract. */
const NOT_OF_DAYS: ReadonlySet<PaymentChange['action']> = new Set(['payment.add', 'payment.out', 'payment.back']);

/** Why this save would be lost or refused by the server, or null when it keeps it. */
function whyNotKept({ termsDays, termsKind }: WindowPayment, action: PaymentChange['action']): string | null {
  if (action.startsWith('invoice.')) return NO_INVOICES;
  if (NOT_OF_DAYS.has(action)) return null;
  return termsDays === null || termsKind === 'working' ? NOT_THESE_DAYS : null;
}

/**
 * Keep the payment added, or what was changed of one there; the saved payment (with its log) or the server's reason, which the form shows.
 *
 * @remarks
 * «Undo» after a delete sends the payment as it was with `receipt.restore`; the server brings back the receipt it kept.
 *
 * @knownIssue scope - who may change a payment is offered to add, correct and remove its invoices, which Vikha does not
 * keep yet (#567): each is refused with that reason
 * @knownIssue scope - who may change a payment is offered working days to pay in, and to leave its days out, which
 * Vikha does not keep yet (#570): each is refused with that reason
 */
export function savePayment(
  store: PaymentsStore,
  payment: WindowPayment,
  change: PaymentChange,
): Promise<WindowPayment> {
  const why = whyNotKept(payment, change.action);
  if (why !== null) return Promise.reject(new Error(why));
  return store.save(payment, change);
}

/**
 * The official rate the form prefills, or null when there is none or the source did not answer.
 *
 * @remarks
 * On null the form asks for the bank's rate, so a slow rate source never blocks recording money; a failure is reported.
 */
export function officialRate(
  store: PaymentsStore,
  reporter: ErrorReporter,
): (date: IsoDate, currency: string) => Promise<number | null> {
  return (date, currency) =>
    orReported(() => store.rate(date, currency), reporter, { action: 'read the official rate', date, currency });
}
