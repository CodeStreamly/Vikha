// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Google asked with the copy's own client, through `openid-client`: where it is asked, the client as the library holds
 * it, its sign-in page, and its answer once every check passed.
 *
 * @remarks
 * Google's addresses are its discovery document's (read 2026-12-22), written here so that starting asks nothing. The
 * library checks the state, the token's issuer, audience, nonce and times, and, asked to (`enableNonRepudiationChecks`),
 * its signature with Google's key set.
 *
 * @security the client's secret - opened from its seal here only, sent to Google's token endpoint and nowhere else
 */
import {
  authorizationCodeGrant,
  buildAuthorizationUrl,
  ClientError,
  Configuration,
  customFetch,
  enableNonRepudiationChecks,
  ResponseBodyError,
  type CustomFetch,
  type ServerMetadata,
  type TokenEndpointResponse,
  type TokenEndpointResponseHelpers,
} from 'openid-client';
import type { KeptClient, NotSignedIn, SignInAnswer, SignInAsked, SignInProof } from '../../application/signInPorts.ts';

/** Where Google gives a token for a code or for a key. */
export const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

/** Where Google is asked. */
const GOOGLE: ServerMetadata = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: TOKEN_ENDPOINT,
  jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
};

/** Told to a person who comes back to a copy whose key no longer opens its client's secret. */
export const UNREADABLE =
  'This copy can no longer read the secret of its Google client; ask its owner to enter it again';

/** The library's codes for an answer that failed a check, as against one that never came. */
const UNPROVEN: readonly string[] = [
  'OAUTH_INVALID_RESPONSE',
  'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
  'OAUTH_JWT_TIMESTAMP_CHECK_FAILED',
  'OAUTH_KEY_SELECTION_FAILED',
];

/** The runtime's own `fetch`, as the library calls it. */
export const ownFetch: CustomFetch = (url, options) => fetch(url, { ...options, body: options.body ?? null });

/** Google as it is asked with this client and this `fetch`, every signature checked. */
export function askedWith(client: Pick<KeptClient, 'id' | 'secret'>, fetcher: CustomFetch): Configuration {
  const config = new Configuration(GOOGLE, client.id, client.secret() ?? undefined);
  config[customFetch] = fetcher;
  enableNonRepudiationChecks(config);
  return config;
}

/**
 * Google's sign-in page for this client, its answer coming to `back`; it asks which account, since unasked it answers
 * with the one it knows and no other could sign in.
 */
export function signInPage(config: Configuration, back: string, { challenge, state, nonce }: SignInAsked): URL {
  return buildAuthorizationUrl(config, {
    redirect_uri: back,
    scope: 'openid email profile',
    prompt: 'select_account',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    nonce,
  });
}

/** Google's own sentence in its refusal, or its code when it says none. */
export function saidIn(refusal: ResponseBodyError): string {
  return refusal.error_description ?? refusal.error;
}

/** The check Google's answer failed, by the library's code; null for any other error. */
export function failedCheck(error: unknown): string | null {
  const code = error instanceof ClientError ? error.code : undefined;
  return code !== undefined && UNPROVEN.includes(code) ? code : null;
}

/**
 * The refusal an error of the exchange means: Google's own reason, or the check its answer failed.
 *
 * @throws Error when Google could not be asked, naming the library's code; any other error as it came.
 */
function refusalOf(error: unknown): NotSignedIn {
  if (error instanceof ResponseBodyError) return { ok: false, reason: saidIn(error) };
  const check = failedCheck(error);
  if (check !== null) {
    return { ok: false, reason: `Google's answer did not pass the checks (${check}); start the sign-in again` };
  }
  if (!(error instanceof ClientError)) throw error;
  throw new Error(`Google could not be asked (${String(error.code)})`, { cause: error });
}

/** The tokens Google gives for a code, with what it signs in them. */
type Tokens = TokenEndpointResponse & TokenEndpointResponseHelpers;

/**
 * What Google gives for the answer a browser brought back, every check passed.
 *
 * @throws ResponseBodyError when Google refuses it; ClientError when its own answer fails a check or never came.
 */
export function granted(config: Configuration, answer: SignInAnswer, proof: SignInProof): Promise<Tokens> {
  const came = new URL(answer.back);
  came.searchParams.set('code', answer.code);
  came.searchParams.set('state', answer.state);
  return authorizationCodeGrant(config, came, {
    pkceCodeVerifier: proof.verifier,
    expectedState: proof.state,
    expectedNonce: proof.nonce,
  });
}

/** What Google gives for the answer a browser brought back, every check passed; else why not. */
export async function tokensFor(
  config: Configuration,
  answer: SignInAnswer,
  proof: SignInProof,
): Promise<{ readonly ok: true; readonly tokens: Tokens } | NotSignedIn> {
  try {
    return { ok: true, tokens: await granted(config, answer, proof) };
  } catch (error: unknown) {
    return refusalOf(error);
  }
}
