// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment as the local server answers it, in the design system's shape: its invoices carry what the page draws of one.
 */
import type { GanttInvoice } from '@vikha/domain';
import type { GanttPayment } from '../../../design-system/index.d.ts';

/** A payment as the server sends it. */
export type WirePayment = Omit<GanttPayment, 'invoices'> & { readonly invoices: readonly GanttInvoice[] };

/**
 * The payment as the page draws it.
 *
 * @remarks
 * Vikha keeps an invoice only once it went out to the client, and neither the legal entity it is from nor the days it
 * is for: those two are told as not known.
 */
export function paymentOf({ invoices, ...payment }: WirePayment): GanttPayment {
  const unknown = { entity: null, from: null, to: null };
  return { ...payment, invoices: invoices.map((invoice) => ({ ...invoice, ...unknown, sent: true })) };
}
