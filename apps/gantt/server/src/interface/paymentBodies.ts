// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of a payment as the page sends it (`POST /api/payments/<id>`), validated strictly at the boundary.
 *
 * @remarks
 * The change's action says what the body carries: `receipt.*` the receipts, `payment.edit` and `payment.assign` the
 * terms changed, `payment.assign` also `remember` (the project keeps the name the payment was filed under),
 * `payment.restore` the place in the history (`step`) of the line to go back before, `payment.notCome` and
 * `payment.unsaid` nothing: the change says it all.
 */
import type { DebtChange, GanttReceipt, PaymentTerms, ReceiptChange, TermsChange } from '@vikha/domain';
import { z } from 'zod';
import type { TermsAsked } from '../domain/changingTerms.ts';
import { CHANGE, read, SEEN, SOURCE } from './bodies.ts';

/** A receipt as the page sends it. */
export const RECEIPT: z.ZodType<GanttReceipt> = z.object({
  date: z.string(),
  amount: z.number(),
  invoice: z.string().nullable().exactOptional(),
  rate: z.number().nullable().exactOptional(),
  rateSource: SOURCE.exactOptional(),
});

/** The receipts of a payment and the change that recorded them. */
const RECEIPTS_SAVE = z.object({
  payment: z.object({ received: z.array(RECEIPT) }),
  seen: SEEN,
  change: z.object({
    action: z.enum(['receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore']),
    ...CHANGE,
  }),
});

/** A text a save may leave out. */
const TEXT = z.string().exactOptional();

/** A number a save may leave out. */
const NUMBER = z.number().exactOptional();

/** The terms a save changes, each optional; anything else is refused, so a save of receipts never passes for one. */
const TERMS: z.ZodType<Partial<PaymentTerms>> = z.strictObject({
  ...{ project: TEXT, title: TEXT, currency: TEXT, dueByContract: z.string().nullable().exactOptional() },
  ...{ amount: NUMBER, termsDays: NUMBER },
});

/** The terms changed and the change; only an assignment remembers the payment's name. */
const TERMS_SAVE = z
  .object({
    payment: TERMS,
    remember: z.boolean().default(false),
    seen: SEEN,
    change: z.object({ action: z.enum(['payment.edit', 'payment.assign']), ...CHANGE }),
  })
  .refine((save) => !save.remember || save.change.action === 'payment.assign', {
    path: ['remember'],
    error: 'only an assignment remembers the name',
  });

/** The line of the history to go back before and the change. */
const RESTORE_SAVE = z.object({
  step: z.number().int().min(0),
  seen: SEEN,
  change: z.object({ action: z.literal('payment.restore'), ...CHANGE }),
});

/** What is said of the payment's money. */
const DEBT_SAVE = z.object({
  seen: SEEN,
  change: z.object({ action: z.enum(['payment.notCome', 'payment.unsaid']), ...CHANGE }),
});

/** The action a save's change names. */
const ACTION = z.object({ change: z.object({ action: z.string() }) });

/** What a payment's save asks for, on the version it was opened at: receipts recorded, terms changed, money not come. */
type PaymentSave =
  | { readonly seen: number; readonly said: DebtChange }
  | { readonly seen: number; readonly received: GanttReceipt[]; readonly change: ReceiptChange }
  | { readonly seen: number; readonly asked: TermsAsked; readonly change: TermsChange };

/** What a payment's save asks for, by the action its change names. */
export function paymentSave(text: string): PaymentSave {
  const { action } = read(ACTION, text).change;
  if (action === 'payment.restore') {
    const { seen, step, change } = read(RESTORE_SAVE, text);
    return { seen, asked: { step }, change };
  }
  if (action === 'payment.notCome' || action === 'payment.unsaid') {
    const { seen, change } = read(DEBT_SAVE, text);
    return { seen, said: change };
  }
  if (action.startsWith('payment.')) {
    const { seen, change, payment, ...rest } = read(TERMS_SAVE, text);
    return { seen, asked: { terms: payment, ...rest }, change };
  }
  const { seen, payment, change } = read(RECEIPTS_SAVE, text);
  return { seen, received: payment.received, change };
}
