// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What of a payment is not settled: an amount there is none of yet, a question whether it comes at all, and a payment
 * taken out.
 *
 * @remarks
 * Such a payment stands in the plan as it was agreed and is no agreed money: it is in no sum of it, is never late and
 * asks for nothing until a person settles it. Money that came is counted whatever its payment waits for.
 */
import type { IsoDate } from './days.ts';

/** Why a payment has no amount: nobody agreed it yet, or the client works it out. */
export const AMOUNT_WHYS = ['notAgreed', 'client'] as const;

/** One of the reasons a payment has no amount. */
export type AmountWhy = (typeof AMOUNT_WHYS)[number];

/** How a payment is taken out: it will not come and stays in sight, or it was added by mistake and leaves the lists. */
export const OUT_KINDS = ['wontCome', 'mistake'] as const;

/** One of the ways a payment is taken out. */
export type OutKind = (typeof OUT_KINDS)[number];

/** What it depends on whether a payment comes at all, who said so and when, to the minute. */
export interface PaymentQuestion {
  on: string;
  by: string;
  at: string;
}

/** That a payment is taken out: how, why, who took it out and when, to the minute. */
export interface PaymentOut {
  kind: OutKind;
  comment: string;
  by: string;
  at: string;
}

/** What a person may leave open of a payment's terms; each absent, as null, on one where it is settled. */
export interface OpenTerms {
  /** Why there is no amount. */
  amountWhy?: AmountWhy | null;
  /** The day the figure the client works out is awaited since. */
  awaitedSince?: IsoDate | null;
  /** That it is in question whether the payment comes. */
  question?: PaymentQuestion | null;
}

/**
 * A payment a milestone's acceptance releases, as one is told of it who sees the acceptance and not the payments.
 *
 * @remarks
 * The amount is closed to them: 0 stands for one there is, null for none. That it is in question is told with the day
 * it was said, not what it depends on nor who said so. What came and what was invoiced are not told: both lists are empty.
 */
export interface PayDay {
  id: string;
  project: string;
  epic: string;
  task: null;
  trigger: 'after';
  title: string;
  amount: 0 | null;
  closed: true;
  amountWhy: AmountWhy | null;
  awaitedSince: IsoDate | null;
  question: { on: null; by: null; at: string } | null;
  currency: string;
  dueByContract: IsoDate | null;
  termsDays: number;
  invoices: never[];
  received: never[];
}

/** What of a payment says whether it is money to expect. */
interface Awaited extends Pick<OpenTerms, 'question'> {
  readonly amount: number | null;
  readonly out?: PaymentOut | null;
}

/** Whether the payment is money to expect: it has its amount, is in no question and is not taken out. */
export function isExpected<P extends Awaited>(payment: P): payment is P & { readonly amount: number } {
  const { amount, question = null, out = null } = payment;
  return amount !== null && question === null && out === null;
}
