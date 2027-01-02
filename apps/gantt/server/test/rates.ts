// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The official rates for the tests: a day's list, a source of them and the lists kept, in memory.
 */
import { StoreAwayError, type ExchangeRates, type RatesCache } from '../src/application/ports.ts';
import { RateService, type RatesFrom } from '../src/application/rates.ts';
import type { DayRates } from '../src/domain/planningRates.ts';
import { StoppedMoment } from './access.ts';
import { CLOCK } from './support.ts';

/** What a unit of each currency is worth in dollars, unless a test says: a euro 1.15, a zloty 0.25, 42 hryvnias one. */
const DOLLARS = { USD: 1, EUR: 1.15, PLN: 0.25, UAH: 1 / 42 };

/** The bank's list of 3 Dec 2026, or of another day, with these rates instead. */
export function makeDayRates(day = '2026-12-03', dollars: Readonly<Record<string, number>> = DOLLARS): DayRates {
  return { name: 'National Bank of Ukraine', day, dollars: new Map(Object.entries(dollars)) };
}

/** A source with a list of its own for every day but those a test gives another answer for; down in 2025. */
export class FakeRates implements ExchangeRates {
  readonly asked: string[] = [];
  readonly given: Map<string, DayRates | Error | null>;

  /** A source answering these days so. */
  constructor(given: Readonly<Record<string, DayRates | Error | null>> = {}) {
    this.given = new Map(Object.entries(given));
  }

  /** The list of the day, or an error for one the source is down on. */
  on(day: string): Promise<DayRates | null> {
    this.asked.push(day);
    if (day.startsWith('2025')) return Promise.reject(new TypeError('NBU down'));
    const answer = this.given.has(day) ? this.given.get(day) : makeDayRates(day);
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? null);
  }
}

/** Lists kept in memory, each under the day it was asked for. */
export class MemoryRates implements RatesCache {
  readonly kept = new Map<string, DayRates>();

  /** The list kept for the day, or null. */
  whole(day: string): Promise<DayRates | null> {
    return this.latest(day, day);
  }

  /** The latest list kept between the two days, or null. */
  latest(from: string, to: string): Promise<DayRates | null> {
    const day = [...this.kept.keys()]
      .filter((one) => one >= from && one <= to)
      .toSorted()
      .at(-1);
    return Promise.resolve(day === undefined ? null : (this.kept.get(day) ?? null));
  }

  /** Keep the list under the day, which is then its own. */
  keep(day: string, rates: DayRates): Promise<void> {
    this.kept.set(day, { ...rates, day });
    return Promise.resolve();
  }
}

/** Lists kept in a database that is away for the asks of these numbers, counted from one. */
export class AwayRates extends MemoryRates {
  readonly #away: ReadonlySet<number>;
  #asks = 0;

  /** None kept yet, and away for these asks. */
  constructor(...away: readonly number[]) {
    super();
    this.#away = new Set(away);
  }

  /** The latest list kept, or the database away. */
  override latest(from: string, to: string): Promise<DayRates | null> {
    this.#asks += 1;
    if (this.#away.has(this.#asks)) return Promise.reject(new StoreAwayError('The database is busy'));
    return super.latest(from, to);
  }
}

/** The rates service on 3 Dec 2026 over a source and lists of its own, none kept yet, unless given. */
export function ratesOver(over: Partial<RatesFrom> = {}): RateService {
  const [source, cache, moment] = [new FakeRates(), new MemoryRates(), new StoppedMoment()];
  return new RateService({ source, cache, clock: CLOCK, moment, reporter: { report: () => undefined }, ...over });
}
