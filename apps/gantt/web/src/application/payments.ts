/**
 * Recording money received: the receipt form's save and the NBU rate it prefills (GanttApp's onPaymentSave and
 * getRate). The page records money received only; payments, invoices and terms come from the contracts and are
 * entered in our database, never in Jira (the PO, 3 Dec 2026).
 * @module
 */
import type { GanttPayment, IsoDate, PaymentChange } from '../../../design-system/index.d.ts';
import type { PaymentsStore } from './ports.ts';

/** Keep the receipt; the saved payment (with its log) or the server's reason, which the form shows. */
export function saveReceipt(store: PaymentsStore, payment: GanttPayment, change: PaymentChange): Promise<GanttPayment> {
  return store.save(payment, change);
}

/** The NBU rate the form prefills; null when the NBU has none or did not answer (the form then asks for the bank's
 * rate), so a slow NBU never blocks recording money. */
export async function nbuRate(store: PaymentsStore, date: IsoDate, currency: string): Promise<number | null> {
  try {
    return await store.rate(date, currency);
  } catch {
    return null;
  }
}
