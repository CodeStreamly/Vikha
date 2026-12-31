// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment added by hand, as it was agreed: its day, its amount or whether it comes at all maybe not settled.
 *
 * @remarks
 * It is of no milestone and has no days to pay of its own, so it is expected on its day by contract; nothing is
 * invoiced or received on it yet. Who added it and when is the first line of its history. Its id is made by our
 * database in a form of its own, so it is told from the ids of a payments file and no file ever brings the same one.
 */
import type { StandingChange } from '@vikha/domain';
import { laidOver, NOTHING_ASKED, type TermsSent } from './askedTerms.ts';
import { checkedTerms, type TermsChecking } from './checkingTerms.ts';
import { logged, reasonProblem, RefusedError } from './recording.ts';
import type { NewPayment, StoredTerms } from './stored.ts';
import { amountTold } from './storedAmount.ts';

/** The terms of a payment to add: whose project it is of, what for and in what currency are always said. */
export type PaymentSent = TermsSent & Required<Pick<TermsSent, 'project' | 'title' | 'currency'>>;

/** The change that adds a payment and what it is checked against. */
interface PaymentAdding extends Omit<TermsChecking, 'by'> {
  readonly change: Omit<StandingChange, 'summary'>;
  readonly people: ReadonlySet<string>;
}

/** The id of a payment added here, of this unique one. */
export function addedId(unique: string): string {
  return `added-${unique}`;
}

/** Whether the id is one our database gave a payment added here. */
export function isAddedHere(id: string): boolean {
  return /^added-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id);
}

/** What was added, in words. */
function summaryOf({ amount, dueByContract, question }: StoredTerms): string {
  const asked = question === undefined ? '' : `, in question: «${question.on}»`;
  return `Payment added: ${amountTold(amount)}, date by contract ${dueByContract ?? 'not agreed'}${asked}`;
}

/**
 * The payment to keep, with the line of its history that says who added it.
 *
 * @throws RefusedError with the reason the form shows.
 */
export function addedPayment(sent: PaymentSent, adding: PaymentAdding): NewPayment {
  const { change, people, at } = adding;
  const problem = reasonProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  const { terms, called } = checkedTerms(laidOver(NOTHING_ASKED, sent), null, { ...adding, by: change.by });
  return {
    ...terms,
    ...{ label: called, epic: null, task: null, trigger: 'after', invoices: [], received: [] },
    log: [logged({ ...change, summary: summaryOf(terms) }, at)],
  };
}
