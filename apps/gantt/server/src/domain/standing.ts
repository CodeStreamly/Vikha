// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a payment stands: taken out for a reason, put back as it was, and what waits until it is.
 *
 * @remarks
 * Nothing of a payment is deleted: one taken out keeps all it had, its question unanswered too, so putting it back
 * needs nothing but that. How it was taken out then leaves the payment and stays in its history.
 */
import type { LogEntry, OutKind, PaymentOut, StandingAction, StandingChange } from '@vikha/domain';
import { logged, reasonProblem, RefusedError } from './recording.ts';
import type { StoredPayment } from './stored.ts';
import { isMoney } from './storedAmount.ts';

/** A change of whether a payment stands, the people of the plan, and the moment it is made. */
interface StandingChanging {
  readonly change: Omit<StandingChange, 'summary'>;
  readonly people: ReadonlySet<string>;
  readonly at: string;
}

/** A line of the log that takes a payment out or puts it back, the second with how it was taken out. */
export type StandingStep = LogEntry<StandingAction> & { readonly before?: { readonly out: Readonly<PaymentOut> } };

/** Each way a payment is taken out, in the words of its history. */
const TAKEN_OUT: Readonly<Record<OutKind, string>> = {
  wontCome: 'Taken out: it will not come',
  mistake: 'Taken out: added by mistake',
};

/** The line of the change, made by a person of the plan with its reason where it needs one. */
function stepOf({ change, people, at }: StandingChanging, summary: string): LogEntry<StandingAction> {
  const problem = reasonProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  return logged({ ...change, summary }, at);
}

/**
 * How the payment is taken out, and the line of its log.
 *
 * @throws RefusedError when it is out already, money was received on it, or no reason is given.
 */
export function takenOut(
  { out, received }: Pick<StoredPayment, 'out' | 'received'>,
  kind: OutKind,
  changing: StandingChanging,
): { readonly out: PaymentOut; readonly step: StandingStep } {
  if (out !== undefined) throw new RefusedError('The payment is taken out already.');
  if (received.length > 0) {
    throw new RefusedError(
      'Money was received on this payment: it is not taken out. Delete the money first if it was entered by mistake.',
    );
  }
  const step = stepOf(changing, TAKEN_OUT[kind]);
  return { out: { kind, comment: step.comment, by: step.by, at: step.at }, step };
}

/**
 * The line of the log that puts the payment back.
 *
 * @throws RefusedError when it is not out.
 */
export function putBack({ out }: Pick<StoredPayment, 'out'>, changing: StandingChanging): StandingStep {
  if (out === undefined) throw new RefusedError('The payment is not taken out: there is nothing to put back.');
  return { ...stepOf(changing, 'Put back'), before: { out } };
}

/** Refuses any other change of a payment while it is taken out. */
export function refuseWhileOut({ out }: Pick<StoredPayment, 'out'>): void {
  if (out !== undefined) throw new RefusedError('The payment is taken out: put it back first.');
}

/** Refuses money received on a payment whose amount nobody knows yet. */
export function refuseNoAmount({ amount }: Pick<StoredPayment, 'amount'>): void {
  if (!isMoney(amount)) {
    throw new RefusedError('The payment has no amount yet: write it before the money received.');
  }
}
