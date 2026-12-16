// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The PM's consent to read the calendar, as `authorize-calendar` saved it, and the access token it gives.
 *
 * @remarks
 * The saved file is Google's «authorized user» JSON: the refresh token and the OAuth client it was given to. The
 * access token is asked for with the refresh token and kept until a minute before it expires; a revoked consent
 * fails each read, and the chart says the calendar was not read.
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { body, fetchSend, HTTP_TIMEOUT, type Send } from '../http.ts';
import { parsed } from '../parse.ts';

/** Google's token endpoint, when the saved file names none. */
export const TOKEN_URI = 'https://oauth2.googleapis.com/token';

/** The saved consent. */
const SAVED = z.object({
  refresh_token: z.string(),
  client_id: z.string(),
  client_secret: z.string(),
  token_uri: z.string().default(TOKEN_URI),
});

/** An access token as Google answers it. */
const ACCESS = z.object({ access_token: z.string(), expires_in: z.number().default(3600) });

/** An access token kept, with when it stops being used. */
interface Kept {
  readonly token: string;
  readonly until: number;
}

/** Access to the calendar as the PM. */
export class GoogleToken {
  readonly send: Send;
  readonly #saved: z.infer<typeof SAVED>;
  readonly #now: () => number;
  #kept: Kept | null = null;

  /** The consent saved in this file; `now` gives the time in milliseconds, for tests. */
  constructor(file: string, send: Send = fetchSend, now: () => number = Date.now) {
    this.#saved = parsed(SAVED, readFileSync(file, 'utf8'));
    this.send = send;
    this.#now = now;
  }

  /** An access token: the one kept while it is good, else a new one. */
  async access(): Promise<string> {
    if (this.#kept !== null && this.#kept.until > this.#now()) return this.#kept.token;
    const form = new URLSearchParams({
      client_id: this.#saved.client_id,
      client_secret: this.#saved.client_secret,
      refresh_token: this.#saved.refresh_token,
      grant_type: 'refresh_token',
    });
    const url = this.#saved.token_uri;
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const answer = await this.send({ method: 'POST', url, headers, body: form.toString(), timeout: HTTP_TIMEOUT });
    const access = parsed(ACCESS, body(answer, url));
    this.#kept = { token: access.access_token, until: this.#now() + (access.expires_in - 60) * 1000 };
    return access.access_token;
  }
}
