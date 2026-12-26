// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's test data for the invoices of a payment, invented. */
import type { PaymentInvoice } from '../../design-system/index.d.ts';

/** Invoice 7 of 1,000, gone to the client on 1 Dec 2026, of no legal entity and no period said. */
export function makeInvoice(over: Partial<PaymentInvoice> = {}): PaymentInvoice {
  const unknown = { entity: null, from: null, to: null };
  return { id: '7', number: '7', date: '2026-12-01', amount: 1000, ...unknown, sent: true, ...over };
}
