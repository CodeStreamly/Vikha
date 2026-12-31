// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the rates need from outside: the source of official rates, and the lists of it kept. */
import type { DayRates } from '../domain/planningRates.ts';

/** The official exchange rates, a whole list of a day at once. */
export interface ExchangeRates {
  /**
   * The rates of that day, or of the latest day before it that has a list; null when there is none; rejects when the
   * source cannot be reached or has only a part of the list.
   */
  on(day: string): Promise<DayRates | null>;
}

/** The lists once fetched: an official rate of a past day never changes. */
export interface RatesCache {
  /** The list kept for the day; null when none is, or only some of its rates are. */
  whole(day: string): Promise<DayRates | null>;
  /** The latest list kept for a day from this one to that one; null when none is. */
  latest(from: string, to: string): Promise<DayRates | null>;
  /** Keep the list for this day; a rate kept for it already stays. */
  keep(day: string, rates: DayRates): Promise<void>;
}
