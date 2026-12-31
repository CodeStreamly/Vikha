// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The planning rates of a workspace: what one unit of a currency is worth in dollars in every total.
 *
 * @remarks
 * A rate is the company's own, given by its payments file, or taken from the source of official rates the day a record
 * is first in the currency, and then kept with whose it is and of which day: a total does not move with the source.
 */
import type { GanttFinance, GanttPlan, RateOrigin } from '@vikha/domain';
import { roundHalfEven } from '@vikha/domain';
import { entriesWhere } from './entries.ts';
import { startingFinance } from './importing.ts';
import { REPORTING } from './recording.ts';
import type { StoredFinance } from './stored.ts';

/** The rates a source gives for one day: their day, whose they are for a person to read, dollars for one unit of each currency. */
export interface DayRates extends RateOrigin {
  readonly dollars: ReadonlyMap<string, number>;
}

/** The records of a plan that say a currency. */
type Records = Pick<GanttPlan, 'payments' | 'unplaced' | 'costs' | 'payDays'>;

/** The decimals a planning rate keeps: a unit of some currencies is worth less than a hundredth of a cent. */
const PLACES = 10;

/** Whether there is an entry of the currency. */
function has(entries: Readonly<Record<string, unknown>>, currency: string): boolean {
  return Object.hasOwn(entries, currency);
}

/** The currencies these records are in. */
function currenciesOf({ payments, unplaced, costs, payDays }: Records): ReadonlySet<string> {
  const used = new Set<string>();
  for (const kind of [payments, unplaced, costs, payDays]) kind?.forEach(({ currency }) => used.add(currency));
  return used;
}

/** The rates of the day as planning rates, but the dollar's, with whose each is. */
function planningOf({ dollars, name, day }: DayRates): Pick<StoredFinance, 'rates' | 'rateSources'> {
  const others = [...dollars].filter(([currency]) => currency !== REPORTING);
  return {
    rates: Object.fromEntries(others.map(([currency, rate]) => [currency, roundHalfEven(rate, PLACES)])),
    rateSources: Object.fromEntries(others.map(([currency]) => [currency, { name, day }])),
  };
}

/** The settings with the rates of `taken` they have none of; a rate already there stays, with whose it is. */
export function withTaken(kept: StoredFinance, taken: StoredFinance): StoredFinance {
  return {
    ...kept,
    rates: { ...taken.rates, ...kept.rates },
    rateSources: { ...entriesWhere(taken.rateSources, (currency) => !has(kept.rates, currency)), ...kept.rateSources },
  };
}

/** Whether there is any entry. */
function isAny(entries: Readonly<Record<string, unknown>>): boolean {
  return Object.keys(entries).length > 0;
}

/** Settings holding only the dollar and those of the rates with a source whose currency passes; null when none does. */
function onlyTaken(
  { rates, rateSources }: Pick<StoredFinance, 'rates' | 'rateSources'>,
  passes: (currency: string) => boolean,
): StoredFinance | null {
  const sources = entriesWhere(rateSources, passes);
  if (!isAny(sources)) return null;
  const starting = startingFinance(null);
  const taken = entriesWhere(rates, (currency) => has(sources, currency));
  return { ...starting, rates: { ...starting.rates, ...taken }, rateSources: sources };
}

/**
 * The rates to keep now that these records are in currencies the settings have no rate for, as settings holding only
 * them and the dollar; null when each has one or none is offered.
 */
export function ratesToTake(kept: StoredFinance, records: Records, offered: DayRates | null): StoredFinance | null {
  if (offered === null) return null;
  const used = currenciesOf(records);
  return onlyTaken(planningOf(offered), (currency) => used.has(currency) && !has(kept.rates, currency));
}

/**
 * The settings the first payments file gives over those there: its rates are the company's own, and of the others only
 * the ones taken from a source stay.
 */
export function withFile(given: StoredFinance, kept: StoredFinance | null): StoredFinance {
  if (kept === null) return given;
  const taken = entriesWhere(kept.rates, (currency) => has(kept.rateSources, currency));
  return withTaken(given, { ...kept, rates: taken });
}

/**
 * What is left of the settings once no payment is, with these currencies still used: the rates taken from a source for
 * them, as they were taken, beside the dollar; null when there are none.
 */
export function withoutPayments(kept: StoredFinance, used: ReadonlySet<string>): StoredFinance | null {
  return onlyTaken(kept, (currency) => used.has(currency));
}

/** The settings as a plan says them: whose the rates are and what is offered, each only where there is any. */
function said({ rateSources, offered, offeredFrom, ...own }: Required<GanttFinance>): GanttFinance {
  return {
    ...own,
    ...(isAny(rateSources) && { rateSources }),
    ...(isAny(offered) && { offered, offeredFrom }),
  };
}

/**
 * The settings on the whole plan, with every rate offered now.
 *
 * @remarks
 * Those of the currencies that have a rate already are among them: `financeSeen` leaves each reader one of the two.
 */
export function financeOf(kept: StoredFinance, offered: DayRates | null): GanttFinance {
  const { reporting, rates, rateSources, paidShare } = kept;
  const now = offered === null ? { rates: {}, rateSources: {} } : planningOf(offered);
  const own = { reporting, rates: { ...rates }, paidShare };
  return said({ ...own, rateSources: { ...rateSources }, offered: now.rates, offeredFrom: now.rateSources });
}

/**
 * The settings of the whole plan as one who is sent these records of it is told them.
 *
 * @security one who sees some of the money - a rate taken from a source says that a record is in its currency, so with
 *   none sent to them it is told as any other currency not used yet: at the rate offered now, among those offered
 */
export function financeSeen(whole: GanttFinance, sent: Records): GanttFinance {
  const { rates, rateSources = {}, offered = {}, offeredFrom = {}, ...own } = whole;
  const used = currenciesOf(sent);
  const isTold = (currency: string): boolean => used.has(currency) || !has(rateSources, currency);
  const told = entriesWhere(rates, isTold);
  const isOffered = (currency: string): boolean => !has(told, currency);
  return said({
    ...{ ...own, rates: told, rateSources: entriesWhere(rateSources, isTold) },
    ...{ offered: entriesWhere(offered, isOffered), offeredFrom: entriesWhere(offeredFrom, isOffered) },
  });
}
