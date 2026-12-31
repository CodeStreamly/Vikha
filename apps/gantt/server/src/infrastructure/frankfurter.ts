// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The National Bank of Ukraine's official exchange rates, asked of Frankfurter (https://frankfurter.dev), which gathers
 * the banks' own lists: free, with no key.
 *
 * @remarks
 * `GET https://api.frankfurter.dev/v2/rates?base=USD&providers=NBU&date=2026-12-30` answers a whole day,
 * `[{"date": "2026-12-30", "base": "USD", "quote": "PLN", "rate": 4.1533}, ...]`: how many of `quote` one dollar is, the
 * dollar and the hryvnia among them. A day with no list of its own answers the latest one before it, each row with its
 * own `date`; `[]`: there is none. Asked too often, it answers 429. A currency the bank has no rate for on the day comes
 * with its latest one of the two weeks before, so a list only partly in holds the rest at the day before it.
 *
 * One bank is asked for by name because the page says whose rate a receipt has. A person waits on the answer, so it is
 * asked once with a short timeout and no retries.
 */
import { z } from 'zod';
import type { ExchangeRates } from '../application/ports.ts';
import type { DayRates } from '../domain/planningRates.ts';
import { body, fetchSend, type Send } from './http.ts';
import { parsed } from './parse.ts';

/** The service's rates of a day. */
export const FRANKFURTER = 'https://api.frankfurter.dev/v2/rates';

/** The bank whose rates are asked for, as the service calls it. */
const PROVIDER = 'NBU';

/** The same bank, by the name a person knows it by. */
export const BANK = 'National Bank of Ukraine';

/** Seconds a person waits for the answer. */
const TIMEOUT = 8;

/** Listed among the currencies, though nobody is paid in them: gold, silver, platinum, palladium and the IMF's unit. */
const NO_MONEY: ReadonlySet<string> = new Set(['XAU', 'XAG', 'XPT', 'XPD', 'XDR']);

/** The answer. */
const ANSWER = z.array(
  z.object({
    date: z.iso.date(),
    base: z.literal('USD'),
    quote: z.string().regex(/^[A-Z]{3}$/u),
    rate: z.number().positive(),
  }),
);

/** The bank's rates over this sender. */
export class FrankfurterRates implements ExchangeRates {
  readonly #send: Send;

  /** The service asked with this sender, `fetch` by default. */
  constructor(send: Send = fetchSend) {
    this.#send = send;
  }

  /**
   * The bank's list of that day, or the latest before it; a row left from an earlier list is not of it.
   *
   * @throws Error when most rows are left from an earlier list: the day's own is not all in yet, and it would be kept so.
   */
  async on(day: string): Promise<DayRates | null> {
    const params = new URLSearchParams({ base: 'USD', providers: PROVIDER, date: day });
    const url = `${FRANKFURTER}?${params.toString()}`;
    const rows = parsed(ANSWER, body(await this.#send({ method: 'GET', url, timeout: TIMEOUT }), url));
    const latest = rows
      .map(({ date }) => date)
      .sort()
      .at(-1);
    if (latest === undefined) return null;
    const ofDay = rows.filter(({ date }) => date === latest);
    if (ofDay.length * 2 <= rows.length) {
      throw new Error(`only some of the rates of ${latest} are in, and the others are of an earlier day`);
    }
    const listed = ofDay.filter(({ quote }) => !NO_MONEY.has(quote));
    return { name: BANK, day: latest, dollars: new Map(listed.map(({ quote, rate }) => [quote, 1 / rate])) };
  }
}
