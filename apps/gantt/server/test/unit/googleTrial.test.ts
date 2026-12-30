// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Google asked with a client on trial: about the client with a made-up code, where only one it does not know is refused;
 * then for whoever signs in with it, by the same rules as with the client in use.
 *
 * @remarks
 * Google is in memory (`test/ownSignIn.ts`); nothing is sent anywhere. The clock stands at 15 Jan 2027.
 */
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { ClientError } from 'openid-client';
import { test } from 'vitest';
import { UnprovenAnswerError, type CameBack } from '../../src/application/signInTrialPorts.ts';
import { GoogleTrial } from '../../src/infrastructure/google/trial.ts';
import type { TrialFailure } from '@vikha/domain';
import { makeEmail } from '../factories.ts';
import { makeClaims, makeUnvouched, MemoryProvider, MemorySessions, stopTheClock } from '../ownSignIn.ts';
import { makeProof } from '../signingIn.ts';

stopTheClock();

/** Where Google answers the copy. */
const REGISTERED = 'http://127.0.0.1:63300/auth/back';

/** The client on trial. */
const CLIENT = { id: 'client-2', secret: (): string => 'client-secret-2' };

/** What Google answers a code nobody was given, by its status and body. */
const REFUSALS = {
  unknown: { status: 401, body: { error: 'invalid_client', error_description: 'The OAuth client was not found.' } },
  bare: { status: 401, body: { error: 'invalid_client' } },
  code: { status: 400, body: { error: 'invalid_grant', error_description: 'Malformed auth code.' } },
} as const;

/** Google asked with the client on trial through this provider, over the accounts these sessions know. */
function trialOver(provider: Pick<MemoryProvider, 'fetch'>, sessions = new MemorySessions()): GoogleTrial {
  return new GoogleTrial(CLIENT, { registered: REGISTERED, sessions }, provider.fetch);
}

/** Who comes back from Google when it says this of them, over the accounts these sessions know. */
function cameAs(claims: Parameters<typeof makeClaims>[0], sessions?: MemorySessions): Promise<CameBack | TrialFailure> {
  const provider = new MemoryProvider(makeClaims({ aud: 'client-2', ...claims }));
  return trialOver(provider, sessions).came({ code: 'code-1', state: 'secret-2' }, makeProof());
}

/** What the client is refused with by a provider that answers so. */
function refusedBy(refusal: { readonly status: number; readonly body: unknown }): Promise<string | null> {
  const provider = new MemoryProvider();
  provider.refusal = refusal;
  return trialOver(provider).refusedClient();
}

/** The code the library gave this error of its own; undefined for any other error. */
function codeOf(error: unknown): string | undefined {
  return error instanceof ClientError ? error.code : undefined;
}

test('Google is asked at its token endpoint with the id, the secret and the registered address', async () => {
  const provider = new MemoryProvider();
  provider.refusal = REFUSALS.code;
  await trialOver(provider).refusedClient();
  const [asked] = provider.asked;
  assert.deepEqual(
    [provider.asked.length, asked?.url, asked?.form['client_id'], asked?.form['client_secret']],
    [1, 'https://oauth2.googleapis.com/token', 'client-2', 'client-secret-2'],
  );
  assert.deepEqual([asked?.form['grant_type'], asked?.form['redirect_uri']], ['authorization_code', REGISTERED]);
});

test('Google is asked about the client with a code nobody was given and a verifier as long as PKCE wants one', async () => {
  const provider = new MemoryProvider();
  provider.refusal = REFUSALS.code;
  await trialOver(provider).refusedClient();
  const form = provider.asked[0]?.form;
  assert.deepEqual(
    [form?.['code'], form?.['code_verifier']],
    ['vikha-asks-whether-this-client-is-known', 'asked--------------------------------------'],
  );
});

test('a client Google does not know is refused with its sentence, or its code when it says none', async () => {
  const said = [await refusedBy(REFUSALS.unknown), await refusedBy(REFUSALS.bare)];
  assert.deepEqual(said, ['The OAuth client was not found.', 'invalid_client']);
});

test('a client whose made-up code alone is refused is one Google knows', async () => {
  assert.equal(await refusedBy(REFUSALS.code), null);
});

test('Google away is an error that holds no secret, and so is an answer that is not its own', async () => {
  const away = trialOver({ fetch: () => Promise.reject(new TypeError('fetch failed')) });
  const other = refusedBy({ status: 502, body: 'Bad gateway' });
  const errors = await Promise.all(
    [away.refusedClient(), other].map((asked) => asked.then(String, (error: unknown) => inspect(error, { depth: 9 }))),
  );
  assert.deepEqual(
    errors.map((error) => [error.includes('Error'), error.includes('client-secret')]),
    [
      [true, false],
      [true, false],
    ],
  );
});

test('#430 AC2: the browser goes to Google asking for no mail, with the client on trial, the registered address and no company, never the secret', () => {
  const asked = { challenge: 'challenge-1', state: 'state-1', nonce: 'nonce-1' };
  const url = new URL(trialOver(new MemoryProvider()).startUrl(asked));
  assert.deepEqual(
    [`${url.origin}${url.pathname}`, Object.fromEntries(url.searchParams)],
    [
      'https://accounts.google.com/o/oauth2/v2/auth',
      {
        ...{ client_id: 'client-2', response_type: 'code', redirect_uri: REGISTERED, scope: 'openid email profile' },
        ...{ prompt: 'select_account', code_challenge: 'challenge-1', code_challenge_method: 'S256' },
        ...{ state: 'state-1', nonce: 'nonce-1' },
      },
    ],
  );
});

test('the account Google signs for comes back with its name, address and company; its address stands for no name or an empty one', async () => {
  const personal = makeEmail('dana', 'gmail.com');
  const [dana, unnamed, empty] = [
    await cameAs({}),
    await cameAs({ name: undefined, hd: undefined, email: personal }),
    await cameAs({ name: ' ' }),
  ];
  assert.deepEqual(
    [dana, unnamed, empty],
    [
      { account: { name: 'Dana Reyes', email: makeEmail(), domain: 'acme.example' }, unvouched: null },
      { account: { name: personal, email: personal, domain: null }, unvouched: null },
      { account: { name: makeEmail(), email: makeEmail(), domain: 'acme.example' }, unvouched: null },
    ],
  );
});

test('the code is exchanged with the client on trial, its secret, the verifier and the registered address', async () => {
  const provider = new MemoryProvider(makeClaims({ aud: 'client-2' }));
  await trialOver(provider).came({ code: 'code-1', state: 'secret-2' }, makeProof());
  assert.deepEqual(provider.asked[0]?.form, {
    ...{ grant_type: 'authorization_code', code: 'code-1', code_verifier: 'secret-1', redirect_uri: REGISTERED },
    ...{ client_id: 'client-2', client_secret: 'client-secret-2' },
  });
});

test('an address Google does not vouch for, or one of another account here, comes back with why', async () => {
  const sessions = new MemorySessions();
  sessions.accounts.set(makeEmail(), 'sub-other');
  const personal = await cameAs({ hd: undefined });
  const unverified = await cameAs({ email_verified: false });
  const anothers = await cameAs({}, sessions);
  assert.deepEqual(
    [personal, unverified, anothers].map((back) => ('account' in back ? back.unvouched : back)),
    [
      makeUnvouched(makeEmail()).reason,
      `Google does not vouch for ${makeEmail()}; verify it there first`,
      `${makeEmail()} is known here as another Google account; ask the owner of this copy to allow this one`,
    ],
  );
});

test('Google refusing the client is a wrong secret, and refusing anything else a failure, each in its words', async () => {
  const refusals = [REFUSALS.unknown, REFUSALS.code, { status: 400, body: { error: 'invalid_request' } }];
  const failures = refusals.map((refusal) => {
    const provider = new MemoryProvider();
    provider.refusal = refusal;
    return trialOver(provider).came({ code: 'code-1', state: 'secret-2' }, makeProof());
  });
  assert.deepEqual(await Promise.all(failures), [
    { kind: 'wrongSecret', reason: 'The OAuth client was not found.' },
    { kind: 'failed', reason: 'Malformed auth code.' },
    { kind: 'failed', reason: 'invalid_request' },
  ]);
});

test('an account signed for another sign-in, another client or by a forged key is not proven to be to this trial', async () => {
  const forged = new MemoryProvider(makeClaims({ aud: 'client-2' }));
  forged.isForged = true;
  const answers = [
    cameAs({ nonce: 'secret-9' }),
    cameAs({ aud: 'client-1' }),
    trialOver(forged).came({ code: 'code-1', state: 'secret-2' }, makeProof()),
  ];
  const thrown = await Promise.all(answers.map((answer) => answer.catch((error: unknown) => error)));
  assert.deepEqual(
    thrown.map((error) => error instanceof UnprovenAnswerError),
    [true, true, true],
  );
  assert.deepEqual(
    thrown.map((error) => (error instanceof Error ? [error.message, codeOf(error.cause)] : error)),
    ['OAUTH_JWT_CLAIM_COMPARISON_FAILED', 'OAUTH_JWT_CLAIM_COMPARISON_FAILED', 'OAUTH_INVALID_RESPONSE'].map(
      (check) => [`Google's answer did not pass the checks (${check})`, check],
    ),
  );
});

test('Google away while an account comes back is an error that holds no secret, and not an unproven answer', async () => {
  const away = trialOver({ fetch: () => Promise.reject(new TypeError('fetch failed')) });
  const error = await away.came({ code: 'code-1', state: 'secret-2' }, makeProof()).catch((thrown: unknown) => thrown);
  assert.deepEqual([error instanceof Error, error instanceof UnprovenAnswerError], [true, false]);
  assert.equal(inspect(error, { depth: 9 }).includes('client-secret'), false);
});

test('a Google that takes even the made-up code refuses no client', async () => {
  const provider = new MemoryProvider(makeClaims({ aud: 'client-2', nonce: 'asked' }));
  assert.equal(await trialOver(provider).refusedClient(), null);
});
