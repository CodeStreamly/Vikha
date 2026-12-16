// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The official rate of a day, crossed to US dollars, kept once fetched.
 */
import { roundHalfEven } from '@vikha/domain';
import { REPORTING, RefusedError } from '../domain/recording.ts';
import type { Clock, ExchangeRates, RatesCache } from './ports.ts';

/** Dollars per unit of a currency on a day. */
export class RateService {
  readonly #rates: ExchangeRates;
  readonly #cache: RatesCache;
  readonly #clock: Clock;

  /** A service asking the official source, through the cache. */
  constructor(rates: ExchangeRates, cache: RatesCache, clock: Clock) {
    this.#rates = rates;
    this.#cache = cache;
    this.#clock = clock;
  }

  /**
   * Dollars per one unit of the currency on that day; null when the source has no rate for it.
   *
   * @throws RefusedError for a day after today.
   */
  async usdPer(day: string, currency: string): Promise<number | null> {
    if (day > this.#clock.today()) throw new RefusedError('no rate for a day after today');
    if (currency === REPORTING) return 1;
    const unit = await this.#uah(day, currency);
    const usd = await this.#uah(day, REPORTING);
    return unit === null || usd === null ? null : roundHalfEven(unit / usd, 6);
  }

  /** Hryvnias per unit, from the cache, else from the source (and then kept). */
  async #uah(day: string, currency: string): Promise<number | null> {
    const cached = await this.#cache.get(day, currency);
    if (cached !== null) return cached;
    const fetched = await this.#rates.uah(day, currency);
    if (fetched !== null) await this.#cache.put(day, currency, fetched);
    return fetched;
  }
}
