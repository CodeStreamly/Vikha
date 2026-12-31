// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The terms somebody asks a payment to have: what was sent laid over what the payment says now, nothing checked yet
 * (`checkingTerms.ts`).
 */
import type { AmountWhy, IsoDate, OpenTerms, PaymentTerms } from '@vikha/domain';
import { amountShown } from './storedAmount.ts';
import type { StoredTerms } from './stored.ts';

/** The terms sent, each optional; of a question only what the payment depends on: who said so and when is not asked. */
export interface TermsSent extends Partial<Omit<PaymentTerms, 'question'>> {
  readonly question?: { readonly on: string } | null;
}

/** Terms asked for, whole: under no project while none was chosen, null for each that is not left open. */
export interface AskedTerms extends Omit<PaymentTerms, 'project' | keyof OpenTerms> {
  readonly project: string | null;
  readonly amountWhy: AmountWhy | null;
  readonly awaitedSince: IsoDate | null;
  readonly question: { readonly on: string } | null;
}

/** The terms of a payment that says nothing yet. */
export const NOTHING_ASKED: AskedTerms = {
  ...{ project: null, title: '', amount: null, currency: '', dueByContract: null, termsDays: 0 },
  ...{ amountWhy: null, awaitedSince: null, question: null },
};

/** Stored terms as they would be asked for. */
export function sentLike({ amount, question, ...terms }: StoredTerms): AskedTerms {
  return { ...terms, amountWhy: null, awaitedSince: null, ...amountShown(amount), question: question ?? null };
}

/**
 * The amount asked for with why there is none: said together, so that a figure ends both the reason and the day it was
 * awaited since, and a reason alone means there is no amount.
 */
function amountAsked(
  held: AskedTerms,
  { amount, amountWhy = null, awaitedSince = null }: TermsSent,
): Pick<AskedTerms, 'amount' | 'amountWhy' | 'awaitedSince'> {
  if (amount === undefined && amountWhy === null) {
    return { amount: held.amount, amountWhy: held.amountWhy, awaitedSince: awaitedSince ?? held.awaitedSince };
  }
  return { amount: amount ?? null, amountWhy, awaitedSince };
}

/** What was sent laid over the terms held, the texts without the spaces around them. */
export function laidOver(held: AskedTerms, sent: TermsSent): AskedTerms {
  const { title, question } = { ...held, ...sent };
  return {
    ...{ ...held, ...sent, ...amountAsked(held, sent) },
    title: title.trim(),
    question: question === null ? null : { on: question.on.trim() },
  };
}
