// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of a payment as the page sends it, validated strictly at the boundary: one added (`POST /api/payments`), and
 * whatever is done to one already there (`POST /api/payments/<id>`).
 *
 * @remarks
 * The change's action says what the body carries: `receipt.*` the receipts, `payment.edit` and `payment.assign` the
 * terms changed, `payment.assign` also `remember` (the project keeps the name the payment was filed under),
 * `payment.restore` the place in the history (`step`) of the line to go back before, `payment.out` how it is taken out
 * (why is the change's comment), `payment.notCome`, `payment.unsaid` and `payment.back` nothing: the change says it all.
 * Of a question only what the payment depends on is read: who said so and when is the server's.
 */
import {
  AMOUNT_WHYS,
  OUT_KINDS,
  type DebtChange,
  type GanttReceipt,
  type OutKind,
  type ReceiptChange,
  type StandingChange,
  type TermsChange,
} from '@vikha/domain';
import { z } from 'zod';
import type { PaymentSent } from '../domain/addingPayment.ts';
import type { TermsSent } from '../domain/askedTerms.ts';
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

/** The day by contract, null for not agreed. */
const DUE = z.string().nullable();

/** What a payment may leave open, each of it optional: its amount with why there is none, and the question. */
const OPEN = {
  amount: z.number().nullable().exactOptional(),
  amountWhy: z.enum(AMOUNT_WHYS).nullable().exactOptional(),
  awaitedSince: z.string().nullable().exactOptional(),
  question: z.object({ on: z.string() }).nullable().exactOptional(),
};

/** The terms a save changes, each optional; anything else is refused, so a save of receipts never passes for one. */
const TERMS: z.ZodType<TermsSent> = z.strictObject({
  ...{ project: TEXT, title: TEXT, currency: TEXT, dueByContract: DUE.exactOptional() },
  ...{ ...OPEN, termsDays: z.number().exactOptional() },
});

/** The payment to add; anything else is refused, an id and money received among it. */
const PAYMENT: z.ZodType<PaymentSent> = z.strictObject({
  ...{ project: z.string(), title: z.string(), currency: z.string(), dueByContract: DUE },
  ...OPEN,
});

/** Who made a change and why. */
const SIGNED = z.object(CHANGE);

/** The change of each save, by the action it names. */
const CHANGED = {
  added: SIGNED.extend({ action: z.literal('payment.add') }),
  restored: SIGNED.extend({ action: z.literal('payment.restore') }),
  said: SIGNED.extend({ action: z.enum(['payment.notCome', 'payment.unsaid']) }),
  out: SIGNED.extend({ action: z.literal('payment.out') }),
  back: SIGNED.extend({ action: z.literal('payment.back') }),
};

/** The payment added and the change. */
const ADD_SAVE = z.object({ payment: PAYMENT, change: CHANGED.added });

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

/** The version of the payment a save was opened at. */
const OPENED = z.object({ seen: SEEN });

/** The line of the history to go back before and the change. */
const RESTORE_SAVE = OPENED.extend({ step: z.number().int().min(0), change: CHANGED.restored });

/** Why a payment is taken out, as the page sends it. */
const OUT = z.object({ out: z.object({ kind: z.enum(OUT_KINDS) }) });

/** How the payment is taken out. */
const OUT_SAVE = OPENED.extend({ payment: OUT, change: CHANGED.out });

/** The action a save's change names. */
const ACTION = z.object({ change: z.object({ action: z.string() }) });

/**
 * What a payment's save asks for, on the version it was opened at: receipts recorded, terms changed, money not come,
 * the payment taken out (`kind`: how) or put back (null).
 */
type PaymentSave =
  | { readonly seen: number; readonly said: DebtChange }
  | { readonly seen: number; readonly received: GanttReceipt[]; readonly change: ReceiptChange }
  | { readonly seen: number; readonly asked: TermsAsked; readonly change: TermsChange }
  | { readonly seen: number; readonly kind: OutKind | null; readonly change: StandingChange };

/** The payment a save adds, and the change. */
export function paymentAdded(text: string): z.infer<typeof ADD_SAVE> {
  return read(ADD_SAVE, text);
}

/** What was said of the payment's money. */
function debtSaid(text: string): PaymentSave {
  const { seen, change } = read(OPENED.extend({ change: CHANGED.said }), text);
  return { seen, said: change };
}

/** The saves that carry something else than terms or receipts, each by its action. */
const READERS = new Map<string, (text: string) => PaymentSave>([
  [
    'payment.restore',
    (text) => {
      const { seen, step, change } = read(RESTORE_SAVE, text);
      return { seen, asked: { step }, change };
    },
  ],
  [
    'payment.out',
    (text) => {
      const { seen, payment, change } = read(OUT_SAVE, text);
      return { seen, kind: payment.out.kind, change };
    },
  ],
  ['payment.back', (text) => ({ ...read(OPENED.extend({ change: CHANGED.back }), text), kind: null })],
  ['payment.notCome', debtSaid],
  ['payment.unsaid', debtSaid],
]);

/** What a payment's save asks for, by the action its change names. */
export function paymentSave(text: string): PaymentSave {
  const { action } = read(ACTION, text).change;
  const reader = READERS.get(action);
  if (reader !== undefined) return reader(text);
  if (action.startsWith('payment.')) {
    const { seen, change, payment, ...rest } = read(TERMS_SAVE, text);
    return { seen, asked: { terms: payment, ...rest }, change };
  }
  const { seen, payment, change } = read(RECEIPTS_SAVE, text);
  return { seen, received: payment.received, change };
}
