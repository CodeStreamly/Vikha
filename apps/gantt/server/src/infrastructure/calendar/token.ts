// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A consent to reach a calendar, and the access token it gives: the PM's, as `authorize-calendar` saved it, or the one
 * an account gave when it connected the calendar.
 *
 * @remarks
 * A consent is Google's «authorized user» JSON: the refresh token and the OAuth client it was given to. The access
 * token is asked for with the refresh token and kept until a minute before it expires; a revoked consent fails each
 * read, and the chart says the calendar was not read.
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { body, fetchSend, HTTP_TIMEOUT, type Send } from '../http.ts';
import { TOKEN_ENDPOINT } from '../google/asking.ts';
import { parsed } from '../parse.ts';

/** The saved consent. */
const SAVED = z.object({
  refresh_token: z.string(),
  client_id: z.string(),
  client_secret: z.string(),
  token_uri: z.string().default(TOKEN_ENDPOINT),
});

/** A consent: the refresh token, and the client it was given to. */
type Consent = z.infer<typeof SAVED>;

/** The consent saved in this file. */
export function savedConsent(file: string): Consent {
  return parsed(SAVED, readFileSync(file, 'utf8'));
}

/** An access token as Google answers it. */
const ACCESS = z.object({ access_token: z.string(), expires_in: z.number().default(3600) });

/** An access token kept, with when it stops being used. */
interface Kept {
  readonly token: string;
  readonly until: number;
}

/** Access to a calendar as whoever gave the consent. */
export class GoogleToken {
  readonly send: Send;
  readonly #consent: Consent;
  readonly #now: () => number;
  #kept: Kept | null = null;

  /** By this consent; `now` gives the time in milliseconds, for tests. */
  constructor(consent: Consent, send: Send = fetchSend, now: () => number = Date.now) {
    this.#consent = consent;
    this.send = send;
    this.#now = now;
  }

  /** An access token: the one kept while it is good, else a new one. */
  async access(): Promise<string> {
    if (this.#kept !== null && this.#kept.until > this.#now()) return this.#kept.token;
    const form = new URLSearchParams({
      client_id: this.#consent.client_id,
      client_secret: this.#consent.client_secret,
      refresh_token: this.#consent.refresh_token,
      grant_type: 'refresh_token',
    });
    const url = this.#consent.token_uri;
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const answer = await this.send({ method: 'POST', url, headers, body: form.toString(), timeout: HTTP_TIMEOUT });
    const access = parsed(ACCESS, body(answer, url));
    this.#kept = { token: access.access_token, until: this.#now() + (access.expires_in - 60) * 1000 };
    return access.access_token;
  }
}
