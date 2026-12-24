// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Google asked with a client on trial (#237): whether it knows the client's id and secret, before anyone signs in with
 * them.
 *
 * @remarks
 * Google's token endpoint checks the client before the code (asked 2026-12-23), so a made-up code tells the two apart:
 * `invalid_client` refuses the client, any other error the code alone.
 *
 * @security the client's secret - sent to Google's token endpoint and nowhere else; no error of the library holds it
 */
import { ResponseBodyError, type CustomFetch } from 'openid-client';
import type { TrialProvider } from '../../application/ports.ts';
import type { KeptTrial } from '../../application/signInTrialPorts.ts';
import { askedWith, granted, ownFetch, saidIn } from './asking.ts';

/** How long a save waits for Google, in seconds. */
const WAITS = 10;

/** The code nobody was given, and what a sign-in with it would be proven by. */
const MADE_UP = { code: 'vikha-asks-whether-this-client-is-known', state: 'asked', nonce: 'asked' };

/** The verifier that goes with it: 43 characters, the fewest PKCE takes. */
const VERIFIER = 'asked'.padEnd(43, '-');

/** Google asked with the client on trial. */
export class GoogleTrial implements TrialProvider {
  readonly #client: Pick<KeptTrial, 'id' | 'secret'>;
  readonly #registered: string;
  readonly #fetcher: CustomFetch;

  /** With this client, Google answering the copy at this address, and this `fetch`. */
  constructor(client: Pick<KeptTrial, 'id' | 'secret'>, registered: string, fetcher: CustomFetch = ownFetch) {
    this.#client = client;
    this.#registered = registered;
    this.#fetcher = fetcher;
  }

  /** What Google says when it refuses the client's id or secret; null when it refuses the made-up code alone. */
  async refusedClient(): Promise<string | null> {
    const config = askedWith(this.#client, this.#fetcher);
    config.timeout = WAITS;
    const { code, state, nonce } = MADE_UP;
    try {
      await granted(config, { code, state, back: this.#registered }, { verifier: VERIFIER, state, nonce });
      return null;
    } catch (error: unknown) {
      if (!(error instanceof ResponseBodyError)) throw error;
      return error.error === 'invalid_client' ? saidIn(error) : null;
    }
  }
}
