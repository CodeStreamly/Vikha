// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Google asked with a client on trial (#237): whether it knows the client's id and secret, before anyone signs in with
 * them, and then who came back from a sign-in with it.
 *
 * @remarks
 * Google's token endpoint checks the client before the code (asked 2026-12-23), so a made-up code tells the two apart:
 * `invalid_client` refuses the client, any other error the code alone. Google is told no company, since the one the
 * client is for is the company of the account that passes.
 *
 * @security the client's secret - sent to Google's token endpoint and nowhere else; no error of the library holds it
 */
import type { TrialFailure } from '@vikha/domain';
import { ResponseBodyError, type Configuration, type CustomFetch } from 'openid-client';
import type { SignInSessions, TrialProvider } from '../../application/ports.ts';
import type { SignInAnswer, SignInAsked, SignInProof } from '../../application/signInPorts.ts';
import { UnprovenAnswerError, type CameBack, type KeptTrial } from '../../application/signInTrialPorts.ts';
import { askedWith, failedCheck, granted, ownFetch, saidIn, signInPage } from './asking.ts';
import { CLAIMS, personOf } from './claims.ts';
import { unprovenAddress } from './vouching.ts';

/** How long a save, or a trial's end, waits for Google, in seconds. */
const WAITS = 10;

/** The code nobody was given, and what a sign-in with it would be proven by. */
const MADE_UP = { code: 'vikha-asks-whether-this-client-is-known', state: 'asked', nonce: 'asked' };

/** The verifier that goes with it: 43 characters, the fewest PKCE takes. */
const VERIFIER = 'asked'.padEnd(43, '-');

/** What a trial asks Google over: the address its answers come to, and the accounts known here by their address. */
interface TrialOver {
  readonly registered: string;
  readonly sessions: Pick<SignInSessions, 'accountWith'>;
}

/** Whether Google refuses the client itself, its id or its secret. */
function refusesClient(refusal: ResponseBodyError): boolean {
  return refusal.error === 'invalid_client';
}

/**
 * How a trial failed by an error of its exchange that is Google's refusal.
 *
 * @throws UnprovenAnswerError when a check of what Google signed failed; any other error as it came.
 */
function failureIn(error: unknown): TrialFailure {
  if (error instanceof ResponseBodyError) {
    return { kind: refusesClient(error) ? 'wrongSecret' : 'failed', reason: saidIn(error) };
  }
  const check = failedCheck(error);
  if (check === null) throw error;
  throw new UnprovenAnswerError(`Google's answer did not pass the checks (${check})`, { cause: error });
}

/** Google asked with the client on trial. */
export class GoogleTrial implements TrialProvider {
  readonly #config: Configuration;
  readonly #over: TrialOver;

  /** With this client over these, asked with this `fetch`. */
  constructor(client: Pick<KeptTrial, 'id' | 'secret'>, over: TrialOver, fetcher: CustomFetch = ownFetch) {
    this.#config = askedWith(client, fetcher);
    this.#config.timeout = WAITS;
    this.#over = over;
  }

  /** What Google says when it refuses the client's id or secret; null when it refuses the made-up code alone. */
  async refusedClient(): Promise<string | null> {
    const { code, state, nonce } = MADE_UP;
    try {
      await granted(this.#config, { code, state, back: this.#over.registered }, { verifier: VERIFIER, state, nonce });
      return null;
    } catch (error: unknown) {
      if (!(error instanceof ResponseBodyError)) throw error;
      return refusesClient(error) ? saidIn(error) : null;
    }
  }

  /** Google's sign-in page for the client. */
  startUrl(asked: SignInAsked): string {
    return signInPage(this.#config, this.#over.registered, asked).toString();
  }

  /** The account Google signs for, held to what a sign-in's is; how the trial failed when Google refuses it. */
  async came(answer: Omit<SignInAnswer, 'back'>, proof: SignInProof): Promise<CameBack | TrialFailure> {
    try {
      const tokens = await granted(this.#config, { ...answer, back: this.#over.registered }, proof);
      const claims = CLAIMS.parse(tokens.claims());
      const { name, email, domain } = personOf(claims);
      const refusal = await unprovenAddress(claims, this.#over.sessions);
      return {
        account: { name: name.trim() === '' ? email : name, email, domain },
        unvouched: refusal?.reason ?? null,
      };
    } catch (error: unknown) {
      return failureIn(error);
    }
  }
}
