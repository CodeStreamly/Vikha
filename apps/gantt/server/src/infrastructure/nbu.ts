// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The National Bank of Ukraine's official exchange rates.
 *
 * @remarks
 * `GET https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=EUR&date=20261201&json` answers
 * `[{"r030": 978, "txt": "Euro", "rate": 48.12, "cc": "EUR", "exchangedate": "01.12.2026"}]`: hryvnias per one unit.
 * An empty list means the NBU sets no rate for that currency. The page waits on this while a person fills the
 * receipt form, so it is asked once with a short timeout and no retries: the form says the NBU did not answer and
 * asks for the bank's rate.
 */
import { z } from 'zod';
import type { ExchangeRates } from '../application/ports.ts';
import { body, fetchSend, type Send } from './http.ts';

/** The NBU's exchange rates service. */
export const NBU = 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange';

/** Seconds the page waits for the NBU. */
const TIMEOUT = 8;

/** The answer. */
const ANSWER = z.array(z.object({ cc: z.string(), rate: z.number() }));

/** The NBU's rates over this sender. */
export class NbuApi implements ExchangeRates {
  readonly #send: Send;

  /** The NBU asked with this sender, `fetch` by default. */
  constructor(send: Send = fetchSend) {
    this.#send = send;
  }

  /** Hryvnias per unit on that day; null when the NBU sets none. */
  async uah(day: string, currency: string): Promise<number | null> {
    const params = new URLSearchParams({ valcode: currency, date: day.replaceAll('-', ''), json: '' });
    const url = `${NBU}?${params.toString()}`;
    const text = body(await this.#send({ method: 'GET', url, timeout: TIMEOUT }), url);
    const rates = ANSWER.parse(JSON.parse(text)).filter((r) => r.cc === currency && r.rate > 0);
    return rates[0]?.rate ?? null;
  }
}
