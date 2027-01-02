// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The official rates to US dollars: of the day money came, and those a new currency may be used at today; a day's list
 * is asked for once and kept.
 */
import { addDays, roundHalfEven } from '@vikha/domain';
import type { DayRates } from '../domain/planningRates.ts';
import { REPORTING, RefusedError } from '../domain/recording.ts';
import {
  StoreAwayError,
  type Clock,
  type ErrorReporter,
  type ExchangeRates,
  type Moment,
  type RatesCache,
} from './ports.ts';

/** How long a source that gave no list of the day is left alone, in seconds. */
const LEFT_ALONE = 600;

/** How many days back a list kept still stands in for today's. */
const DAYS_BACK = 10;

/** What the rates are read through: the source, the lists kept, the clocks, and where a source that fails is told. */
export interface RatesFrom {
  readonly source: ExchangeRates;
  readonly cache: RatesCache;
  readonly clock: Pick<Clock, 'today'>;
  readonly moment: Moment;
  readonly reporter: ErrorReporter;
}

/** The rates as a plan asks for them (`RateService`), on its workspace's own day, and where a failure to keep one is told. */
export interface PlanRates {
  /** The rates a currency may be used at now, by what is known already; null when there are none; never rejects. */
  readonly offered: () => Promise<DayRates | null>;
  /** The same once the day's own list was asked for, for one that is to be kept; never rejects. */
  readonly ofDay: () => Promise<DayRates | null>;
  readonly reporter: ErrorReporter;
}

/** The rates found for a day, and until what second they are not looked for again; null: they are the day's own. */
interface Found {
  readonly rates: DayRates | null;
  readonly until: number | null;
}

/** The rates a step read, null for none; and whether it failed for the database the lists are kept in, away for a moment. */
interface Read {
  readonly rates: DayRates | null;
  readonly isAway: boolean;
}

/** Runs of a step by the day it is of: one run for everybody who asks before it is over. */
class SharedByDay {
  readonly #running = new Map<string, Promise<DayRates | null>>();

  /** What the run of this day under way answers, or one begun now. */
  run(day: string, step: () => Promise<DayRates | null>): Promise<DayRates | null> {
    const running = this.#running.get(day);
    if (running !== undefined) return running;
    const begun = step().finally(() => this.#running.delete(day));
    this.#running.set(day, begun);
    return begun;
  }
}

/** Dollars per unit of a currency on a day. */
export class RateService {
  readonly #from: RatesFrom;
  readonly #asking = new SharedByDay();
  readonly #looking = new SharedByDay();
  readonly #found = new Map<string, Found>();

  /** A service asking the official source, through the lists kept. */
  constructor(from: RatesFrom) {
    this.#from = from;
  }

  /**
   * Dollars per one unit of the currency on that day; null when the source has no rate for it.
   *
   * @throws RefusedError for a day after today.
   */
  async usdPer(day: string, currency: string): Promise<number | null> {
    if (day > this.#from.clock.today()) throw new RefusedError('no rate for a day after today');
    if (currency === REPORTING) return 1;
    const rate = (await this.#listOf(day))?.dollars.get(currency);
    return rate === undefined ? null : roundHalfEven(rate, 6);
  }

  /**
   * The rates a currency may be used at on `today`, the asker's own day, by what is known already: that day's, else the
   * latest there are; null when there are none.
   *
   * @remarks
   * The source is asked meanwhile, and the next to ask is told what it answered: everything of a workspace waits for
   * its plan, so a plan waits for the source only on a day's first reading with no list kept. Never rejects.
   */
  async offered(today: string): Promise<DayRates | null> {
    const held = this.#found.get(today);
    const asked = this.ofDay(today);
    if (held !== undefined) return held.rates;
    return (await this.#kept(today)).rates ?? asked;
  }

  /**
   * The same rates once that day's own list was asked for, for one that is to be kept.
   *
   * @remarks
   * A source that fails, or has no list of the day yet, is left alone for ten minutes, and meanwhile the answer is the
   * same. Our own database away is no answer of the source: the next to ask looks again. Never rejects.
   */
  async ofDay(today: string): Promise<DayRates | null> {
    const held = this.#found.get(today);
    if (held !== undefined && (held.until === null || this.#from.moment.seconds() < held.until)) return held.rates;
    return this.#looking.run(today, () => this.#lookedFor(today));
  }

  /**
   * The list of the day, else the latest kept of the days before it; null: there is neither.
   *
   * @remarks
   * Held as found for the day, unless our own database was away for a part of it.
   */
  async #lookedFor(today: string): Promise<DayRates | null> {
    const own = await this.#reported(() => this.#listOf(today), 'read the rates of the day');
    const { rates, isAway } = own.rates === null ? await this.#kept(today) : own;
    if (own.isAway || isAway) return rates;
    const until = rates?.day === today ? null : this.#from.moment.seconds() + LEFT_ALONE;
    for (const day of this.#found.keys()) if (day < addDays(today, -1)) this.#found.delete(day);
    this.#found.set(today, { rates, until });
    return rates;
  }

  /** The latest list kept that may still stand in on this day. */
  #kept(today: string): Promise<Read> {
    return this.#reported(() => this.#from.cache.latest(addDays(today, -DAYS_BACK), today), 'read the rates kept');
  }

  /** What the step read; none when it fails, the failure told to the reporter. */
  async #reported(step: () => Promise<DayRates | null>, action: string): Promise<Read> {
    try {
      return { rates: await step(), isAway: false };
    } catch (error) {
      this.#from.reporter.report(error, { action });
      return { rates: null, isAway: error instanceof StoreAwayError };
    }
  }

  /** The list of the day, one reading of it for everybody who asks before it is over. */
  #listOf(day: string): Promise<DayRates | null> {
    return this.#asking.run(day, () => this.#read(day));
  }

  /** The list kept for the day, else the source's, kept too once it cannot change: the day is over, or it is its own. */
  async #read(day: string): Promise<DayRates | null> {
    const { cache, source, clock } = this.#from;
    const kept = await cache.whole(day);
    if (kept !== null) return kept;
    const rates = await source.on(day);
    if (rates !== null && (day < clock.today() || rates.day === day)) await cache.keep(day, rates);
    return rates;
  }
}

/** The rates a plan asks for, each time of the day this clock tells. */
export function ratesToday(
  official: Pick<RateService, 'offered' | 'ofDay'>,
  clock: Pick<Clock, 'today'>,
  reporter: ErrorReporter,
): PlanRates {
  return { offered: () => official.offered(clock.today()), ofDay: () => official.ofDay(clock.today()), reporter };
}
