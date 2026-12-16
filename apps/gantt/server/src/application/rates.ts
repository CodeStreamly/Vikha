// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The NBU's official rate of a day, crossed to US dollars, kept once fetched.
 */
import { roundHalfEven } from '@vikha/domain';
import { REPORTING, RefusedError } from '../domain/recording.ts';
import type { Clock, NbuRates, RatesCache } from './ports.ts';

/** Dollars per unit of a currency on a day. */
export class RateService {
  readonly #nbu: NbuRates;
  readonly #cache: RatesCache;
  readonly #clock: Clock;

  /** A service asking the NBU, through the cache. */
  constructor(nbu: NbuRates, cache: RatesCache, clock: Clock) {
    this.#nbu = nbu;
    this.#cache = cache;
    this.#clock = clock;
  }

  /**
   * Dollars per one unit of the currency on that day; null when the NBU has no rate for it.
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

  /** Hryvnias per unit, from the cache, else from the NBU (and then kept). */
  async #uah(day: string, currency: string): Promise<number | null> {
    const cached = await this.#cache.get(day, currency);
    if (cached !== null) return cached;
    const fetched = await this.#nbu.uah(day, currency);
    if (fetched !== null) await this.#cache.put(day, currency, fetched);
    return fetched;
  }
}
