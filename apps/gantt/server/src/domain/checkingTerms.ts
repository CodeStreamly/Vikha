// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The terms asked for checked and turned into those our database keeps, for a payment changed and one added alike.
 *
 * @remarks
 * The one thing money received holds is that there is an amount, in its currency: a receipt's amount and rate are in
 * it. An amount below what came is kept: the payment is then paid in full.
 */
import { isPaid, moneyOf, roundHalfEven } from '@vikha/domain';
import type { AskedTerms } from './askedTerms.ts';
import { isDay } from './days.ts';
import { MAX_AMOUNT, RefusedError } from './recording.ts';
import { receiptShown, type StoredPayment, type StoredTerms } from './stored.ts';
import type { StoredAmount } from './storedAmount.ts';

/** The longest title a payment takes, and the longest words of what one in question depends on. */
const MAX_WORDS = 500;

/** The longest terms, in days: ten years. */
const MAX_TERMS = 3650;

/** What terms are checked against: the projects the person sees by id with their names, the currencies, who asks and when. */
export interface TermsChecking {
  readonly projects: ReadonlyMap<string, string>;
  readonly currencies: ReadonlySet<string>;
  /** The team's day, and the moment a question is said at. */
  readonly today: string;
  readonly at: string;
  readonly by: string;
  /** The share received that counts as paid. */
  readonly paidShare: number;
}

/** What a payment already there holds its new terms to: what was received, its currency, its question. */
type Held = Pick<StoredPayment, 'amount' | 'received' | 'question'>;

/** The terms to keep, and what their project is called. */
interface CheckedTerms {
  readonly terms: StoredTerms;
  readonly called: string;
}

/** The name of the project asked for, one of these. */
function projectCalled(project: string | null, projects: TermsChecking['projects']): string {
  if (project === null) throw new RefusedError('the payment needs a project of the plan');
  const name = projects.get(project);
  if (name === undefined) throw new RefusedError('the plan has no such project');
  return name;
}

/** Refuses a currency the payment cannot be in. */
function refuseCurrency({ currency }: AskedTerms, held: Held | null, currencies: ReadonlySet<string>): void {
  if (held?.amount.currency === currency) return;
  if (!currencies.has(currency)) throw new RefusedError(`${currency} is not a currency the plan has a rate for`);
  if (held === null || held.received.length === 0) return;
  const was = held.amount.currency;
  throw new RefusedError(`money was already received in ${was}: delete those receipts before changing the currency`);
}

/** Why there is no amount, and since what day the client's figure is awaited. */
function noAmount({ currency, amountWhy, awaitedSince }: AskedTerms, today: string): StoredAmount {
  if (amountWhy === null) {
    throw new RefusedError('say why there is no amount: it is not agreed yet, or the client works it out');
  }
  if (amountWhy === 'notAgreed' && awaitedSince !== null) {
    throw new RefusedError('only an amount the client works out is awaited since a day');
  }
  const isKnownDay = awaitedSince !== null && isDay(awaitedSince) && awaitedSince <= today;
  if (amountWhy === 'client' && !isKnownDay) {
    throw new RefusedError('the amount the client works out is awaited since a day, today at the latest');
  }
  return { currency, why: amountWhy, since: awaitedSince };
}

/** The amount asked for, or that there is none yet. */
function amountKept(asked: AskedTerms, held: Held | null, today: string): StoredAmount {
  const { amount, currency, amountWhy, awaitedSince } = asked;
  if (amount === null) {
    if (held !== null && held.received.length > 0) {
      throw new RefusedError('money was already received on this payment: it keeps its amount');
    }
    return noAmount(asked, today);
  }
  if (amountWhy !== null || awaitedSince !== null) {
    throw new RefusedError('a payment has its amount or says why there is none, not both');
  }
  const isAboveZero = roundHalfEven(amount, 2) > 0 && amount < MAX_AMOUNT;
  if (!isAboveZero) throw new RefusedError('the amount must be above zero');
  return moneyOf(amount, currency);
}

/** Refuses a day by contract that is no day, and days to pay out of range. */
function refuseDays({ dueByContract, termsDays }: AskedTerms): void {
  if (dueByContract !== null && !isDay(dueByContract)) {
    throw new RefusedError(`${dueByContract} is not a day of the calendar`);
  }
  const isWhole = Number.isInteger(termsDays) && termsDays >= 0 && termsDays <= MAX_TERMS;
  if (!isWhole) throw new RefusedError('the terms must be whole days, from 0 to 3650');
}

/** Refuses a question that says nothing, or one about a payment paid in full. */
function refuseQuestion(
  on: string,
  { amount, received }: Pick<AskedTerms, 'amount'> & Pick<Held, 'received'>,
  paidShare: number,
): void {
  if (on === '' || on.length > MAX_WORDS) {
    throw new RefusedError('say what the payment depends on (up to 500 characters)');
  }
  if (isPaid({ amount, received: received.map(receiptShown) }, { paidShare })) {
    throw new RefusedError('the payment is paid: nothing about it is in question');
  }
}

/** The question asked for: as it was said while its words are the same, else said now by who asks. */
function questionKept(
  { question, amount }: AskedTerms,
  held: Held | null,
  { by, at, paidShare }: TermsChecking,
): Pick<StoredTerms, 'question'> {
  if (question === null) return {};
  const { on } = question;
  if (held?.question?.on === on) return { question: held.question };
  refuseQuestion(on, { amount, received: held?.received ?? [] }, paidShare);
  return { question: { on, by, at } };
}

/**
 * The terms to keep for those asked for, over the payment as it is held; null for one not kept yet.
 *
 * @throws RefusedError with the reason the form shows.
 */
export function checkedTerms(asked: AskedTerms, held: Held | null, checking: TermsChecking): CheckedTerms {
  const { project, title, dueByContract, termsDays } = asked;
  const called = projectCalled(project, checking.projects);
  if (title === '' || title.length > MAX_WORDS) {
    throw new RefusedError('the payment needs a title (up to 500 characters)');
  }
  const amount = amountKept(asked, held, checking.today);
  refuseCurrency(asked, held, checking.currencies);
  refuseDays(asked);
  const question = questionKept(asked, held, checking);
  return { terms: { project, title, amount, dueByContract, termsDays, ...question }, called };
}
