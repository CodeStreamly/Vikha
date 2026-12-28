// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing a payment's own terms: its project, title, amount, currency, day by contract and terms in days.
 *
 * @remarks
 * What was before is read from the payment as stored and what changed is told by the server, never taken from the
 * page. A change keeps everything else of the payment: the milestone and the invoice task stay with one that moves to
 * another project, so it is still expected as before, and the money received stays when the amount falls below it (it
 * is then paid in full). The one thing money received holds is its currency: a receipt's amount and rate are in it.
 */
import { decimal, major, moneyOf, roundHalfEven, type PaymentTerms, type TermsChange } from '@vikha/domain';
import { isDay } from './days.ts';
import { MAX_AMOUNT, reasonProblem, RefusedError } from './recording.ts';
import { termsOf, type StoredPayment, type StoredStep, type StoredTerms } from './stored.ts';

/** The longest title a payment takes. */
const MAX_TITLE = 500;

/** The longest terms, in days: ten years. */
const MAX_TERMS = 3650;

/**
 * What the page asks for: the terms it changes, and whether the project they give is to remember the name the payment
 * was filed under; or the place in the log of the line to go back before.
 */
export type TermsAsked =
  { readonly terms: Partial<PaymentTerms>; readonly remember?: boolean } | { readonly step: number };

/** A change of a payment's terms and what it is checked against: the projects its person sees by id, with their names. */
interface TermsChanging {
  readonly change: Omit<TermsChange, 'summary'>;
  readonly people: ReadonlySet<string>;
  readonly projects: ReadonlyMap<string, string>;
  readonly currencies: ReadonlySet<string>;
}

/** The terms to keep, and in words what changed. */
interface ChangedTerms {
  readonly terms: StoredTerms;
  readonly summary: string;
}

/** Terms asked for, not checked yet: under no project while none was chosen. */
type Unchecked = Omit<PaymentTerms, 'project'> & { readonly project: string | null };

/** Stored terms with the amount in major units, as the page sends them. */
function sentLike({ amount, ...terms }: StoredTerms): Unchecked {
  return { ...terms, amount: major(amount), currency: amount.currency };
}

/** What is wrong with the project or the title; null when nothing is. */
function namingProblem({ project, title }: Unchecked, projects: TermsChanging['projects']): string | null {
  if (project === null) return 'the payment needs a project of the plan';
  if (!projects.has(project)) return 'the plan has no such project';
  return title === '' || title.length > MAX_TITLE ? 'the payment needs a title (up to 500 characters)' : null;
}

/** What is wrong with the day by contract or the terms; null when nothing is. */
function dayProblem({ dueByContract, termsDays }: Unchecked): string | null {
  if (dueByContract !== null && !isDay(dueByContract)) return `${dueByContract} is not a day of the calendar`;
  const isWhole = Number.isInteger(termsDays) && termsDays >= 0 && termsDays <= MAX_TERMS;
  return isWhole ? null : 'the terms must be whole days, from 0 to 3650';
}

/** What is wrong with the amount or the currency; null when nothing is. */
function amountProblem(asked: Unchecked, stored: StoredPayment, currencies: ReadonlySet<string>): string | null {
  const amount = roundHalfEven(asked.amount, 2);
  if (!(amount > 0 && amount < MAX_AMOUNT)) return 'the amount must be above zero';
  const held = stored.amount.currency;
  if (asked.currency === held) return null;
  if (!currencies.has(asked.currency)) return `${asked.currency} is not a currency the plan has a rate for`;
  if (stored.received.length === 0) return null;
  return `money was already received in ${held}: delete those receipts before changing the currency`;
}

/**
 * The line of the log a restore goes back before, with the terms it keeps.
 *
 * @throws RefusedError when there is no such line, or it changed no terms.
 */
function lineBefore(log: readonly StoredStep[], step: number): StoredStep & { readonly before: StoredTerms } {
  const line = log[step];
  if (line?.before === undefined) {
    throw new RefusedError('This line of the history did not change the payment: there is nothing to restore.');
  }
  return { ...line, before: line.before };
}

/** What is asked for, whole, and the words its summary starts with. */
function askedOf(stored: StoredPayment, asked: TermsAsked): readonly [Unchecked, string] {
  if ('step' in asked) {
    const { at, before } = lineBefore(stored.log, asked.step);
    return [sentLike(before), `Restored as before ${at.replace('T', ' ')}`];
  }
  const terms = { ...sentLike(termsOf(stored)), ...asked.terms };
  return [{ ...terms, title: terms.title.trim() }, 'Payment changed'];
}

/** Each term's name and how the summary writes it; a payment of no project by the name it was filed under. */
function told(label: string, projects: TermsChanging['projects']): [string, (terms: StoredTerms) => string][] {
  return [
    [
      'project',
      ({ project }) => (project === null ? `«${label}» (not in the plan)` : (projects.get(project) ?? project)),
    ],
    ['title', ({ title }) => `«${title}»`],
    ['amount', ({ amount }) => `${decimal(amount)} ${amount.currency}`],
    ['date by contract', ({ dueByContract }) => dueByContract ?? 'not agreed'],
    ['terms', ({ termsDays }) => `${String(termsDays)} d`],
  ];
}

/**
 * The terms to keep for this change and what changed from what to what, checked.
 *
 * @throws RefusedError with the reason the form shows.
 */
export function changedTerms(stored: StoredPayment, asked: TermsAsked, changing: TermsChanging): ChangedTerms {
  const { projects } = changing;
  const [wanted, heading] = askedOf(stored, asked);
  const problem =
    reasonProblem(changing.change, changing.people) ??
    namingProblem(wanted, projects) ??
    amountProblem(wanted, stored, changing.currencies) ??
    dayProblem(wanted);
  if (problem !== null) throw new RefusedError(problem);
  const { amount, currency, ...rest } = wanted;
  const terms = { ...rest, amount: moneyOf(amount, currency) };
  const changes = told(stored.label, projects).flatMap(([name, write]) => {
    const [was, is] = [write(stored), write(terms)];
    return is === was ? [] : [`${name} ${was} → ${is}`];
  });
  if (changes.length === 0) throw new RefusedError('Nothing to change: the payment already has these values.');
  return { terms, summary: `${heading}: ${changes.join('; ')}` };
}
