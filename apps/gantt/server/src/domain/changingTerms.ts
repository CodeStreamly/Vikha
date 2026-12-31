// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing a payment's own terms: its project, title, amount, currency, day by contract and terms in days, and whether
 * it is in question that it comes.
 *
 * @remarks
 * What was before is read from the payment as stored and what changed is told by the server, never taken from the
 * page. A change keeps everything else of the payment: the milestone and the invoice task stay with one that moves to
 * another project, so it is still expected as before, and the money received stays when the amount falls below it.
 *
 * An answer that ends the question and does nothing else asks no reason: its line says it all, and keeps the question
 * alone as what was before it.
 */
import { canonical, type TermsChange } from '@vikha/domain';
import { laidOver, sentLike, type AskedTerms, type TermsSent } from './askedTerms.ts';
import { checkedTerms, type TermsChecking } from './checkingTerms.ts';
import { reasonProblem, RefusedError } from './recording.ts';
import { termsBefore, termsOf, type StoredBefore, type StoredPayment, type StoredTerms } from './stored.ts';
import { amountTold } from './storedAmount.ts';

/**
 * What the page asks for: the terms it changes, and whether the project they give is to remember the name the payment
 * was filed under; or the place in the log of the line to go back before.
 */
export type TermsAsked = { readonly terms: TermsSent; readonly remember?: boolean } | { readonly step: number };

/** A change of a payment's terms and what it is checked against. */
interface TermsChanging extends Omit<TermsChecking, 'by'> {
  readonly change: Omit<TermsChange, 'summary'>;
  readonly people: ReadonlySet<string>;
}

/** The terms to keep, what the line of the history keeps of those before, and in words what changed. */
interface ChangedTerms {
  readonly terms: StoredTerms;
  readonly before: StoredBefore;
  readonly summary: string;
}

/**
 * What the payment had before the line of its log a restore names, and when: its terms, or as it is now with the
 * question that line ended.
 *
 * @throws RefusedError when there is no such line, or it changed no terms.
 */
function heldBefore(stored: StoredPayment, step: number): readonly [StoredTerms, string] {
  const line = stored.log[step];
  if (line?.before === undefined || 'out' in line.before) {
    throw new RefusedError('This line of the history did not change the payment: there is nothing to restore.');
  }
  return [termsBefore(line) ?? { ...termsOf(stored), ...line.before }, line.at];
}

/** What is asked for, whole, and the words its summary starts with. */
function askedOf(stored: StoredPayment, asked: TermsAsked): readonly [AskedTerms, string] {
  if ('step' in asked) {
    const [before, at] = heldBefore(stored, asked.step);
    return [sentLike(before), `Restored as before ${at.replace('T', ' ')}`];
  }
  return [laidOver(sentLike(termsOf(stored)), asked.terms), 'Payment changed'];
}

/** Whether all that is asked is that the question ends: the payment will come. */
function isAnswer(stored: StoredPayment, wanted: AskedTerms, { action }: TermsChanging['change']): boolean {
  if (action !== 'payment.edit' || stored.question === undefined) return false;
  return canonical(wanted) === canonical({ ...sentLike(termsOf(stored)), question: null });
}

/** Each term's name and how the summary writes it; a payment of no project by the name it was filed under. */
function told(label: string, projects: TermsChanging['projects']): [string, (terms: StoredTerms) => string][] {
  return [
    [
      'project',
      ({ project }) => (project === null ? `«${label}» (not in the plan)` : (projects.get(project) ?? project)),
    ],
    ['title', ({ title }) => `«${title}»`],
    ['amount', ({ amount }) => amountTold(amount)],
    ['date by contract', ({ dueByContract }) => dueByContract ?? 'not agreed'],
    ['terms', ({ termsDays }) => `${String(termsDays)} d`],
    ['in question', ({ question }) => (question === undefined ? 'no' : `«${question.on}»`)],
  ];
}

/**
 * The terms to keep for this change and what changed from what to what, checked.
 *
 * @throws RefusedError with the reason the form shows.
 */
export function changedTerms(stored: StoredPayment, asked: TermsAsked, changing: TermsChanging): ChangedTerms {
  const { change, people, projects } = changing;
  const [wanted, heading] = askedOf(stored, asked);
  const { question } = stored;
  const isAnswered = isAnswer(stored, wanted, change);
  const problem = reasonProblem(change, people, isAnswered);
  if (problem !== null) throw new RefusedError(problem);
  const { terms } = checkedTerms(wanted, stored, { ...changing, by: change.by });
  const changes = told(stored.label, projects).flatMap(([name, write]) => {
    const [was, is] = [write(stored), write(terms)];
    return is === was ? [] : [`${name} ${was} → ${is}`];
  });
  if (changes.length === 0) throw new RefusedError('Nothing to change: the payment already has these values.');
  const before = isAnswered && question !== undefined ? { question } : termsOf(stored);
  return { terms, before, summary: `${heading}: ${changes.join('; ')}` };
}
