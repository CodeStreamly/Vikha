// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing a payment: the save of its windows and the official rate the receipt form prefills (GanttApp's onPaymentSave and getRate).
 *
 * @remarks
 * The page records money received and changes the payment's own terms; its invoices come from the contracts. All of it
 * is kept in our database, never in the task source.
 */
import type { IsoDate } from '@vikha/domain';
import type { PaymentChange, GanttPayment as WindowPayment } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter, PaymentsStore } from './ports.ts';

/**
 * Keep the receipts or the new terms; the saved payment (with its log) or the server's reason, which the form shows.
 *
 * @remarks
 * «Undo» after a delete sends the payment as it was with `receipt.restore`; the server brings back the receipt it kept.
 */
export function savePayment(
  store: PaymentsStore,
  payment: WindowPayment,
  change: PaymentChange,
): Promise<WindowPayment> {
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
