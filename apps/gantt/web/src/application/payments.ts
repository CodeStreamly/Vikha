// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording money received: the receipt form's save and the official rate it prefills (GanttApp's onPaymentSave and getRate).
 *
 * @remarks
 * The page records money received only; payments, invoices and terms come from the contracts and are entered in our
 * database, never in the task source.
 */
import type { GanttPayment, IsoDate } from '@vikha/domain';
import type { PaymentChange, GanttPayment as WindowPayment } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter, PaymentsStore } from './ports.ts';

/**
 * Keep the receipt; the saved payment (with its log) or the server's reason, which the form shows.
 *
 * @knownIssue scope - the form offers restoring a deleted receipt, which the server does not keep yet: it refuses it
 * with its reason.
 */
export function saveReceipt(
  store: PaymentsStore,
  payment: WindowPayment,
  change: PaymentChange,
): Promise<GanttPayment> {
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
