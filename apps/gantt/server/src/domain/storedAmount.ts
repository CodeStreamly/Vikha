// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment's amount as our database keeps it: money, or its currency alone while there is no amount, and why.
 *
 * @invariant an amount nobody knows is never a zero, and it says one of the two reasons it is not known for.
 */
import { decimal, major, type AmountWhy, type Money, type PaymentTerms } from '@vikha/domain';

/** No amount yet, in the currency it will be in: why, and since what day the client's figure is awaited. */
interface NoAmount {
  readonly currency: string;
  readonly why: AmountWhy;
  /** Null unless the client works it out. */
  readonly since: string | null;
}

/** The amount of a payment, or that there is none. */
export type StoredAmount = Money | NoAmount;

/** Whether there is an amount. */
export function isMoney(amount: StoredAmount): amount is Money {
  return 'minor' in amount;
}

/** The amount as the chart reads it: why there is none said only when there is none. */
export function amountShown(
  amount: StoredAmount,
): Pick<PaymentTerms, 'amount' | 'currency' | 'amountWhy' | 'awaitedSince'> {
  const { currency } = amount;
  if (isMoney(amount)) return { amount: major(amount), currency };
  return { amount: null, currency, amountWhy: amount.why, awaitedSince: amount.since };
}

/** The amount in the words of a history. */
export function amountTold(amount: StoredAmount): string {
  const { currency } = amount;
  if (isMoney(amount)) return `${decimal(amount)} ${currency}`;
  if (amount.since === null) return `not agreed, in ${currency}`;
  return `worked out by the client since ${amount.since}, in ${currency}`;
}
