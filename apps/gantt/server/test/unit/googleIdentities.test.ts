// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The adapter that signs a copy's people in with its own Google client: what the browser is sent to Google with, each
 * check of what comes back (state, nonce, audience, expiry, signature, company, verified email, whose the address is).
 *
 * @remarks
 * Google is in memory (`test/ownSignIn.ts`); nothing is sent anywhere. The clock stands at 15 Jan 2027.
 */
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { test, vi } from 'vitest';
import type { Exchanged, KeptClient, SignedIn } from '../../src/application/signInPorts.ts';
import { GoogleIdentities } from '../../src/infrastructure/google/identities.ts';
import {
  FIRST,
  makeClaims,
  makeCopyClient,
  makeGoogle,
  makeOwnParts,
  makeSessionPerson,
  MemoryProvider,
  MemorySessions,
  NOW,
  stopTheClock,
} from '../ownSignIn.ts';
import { anyone, makeAnswer, makeProof } from '../signingIn.ts';

stopTheClock();

/** What comes of signing in to Acme's copy when the provider says this. */
function signedInAs(claims: Parameters<typeof makeClaims>[0], client = makeCopyClient()): Promise<Exchanged> {
  return makeGoogle(new MemoryProvider(makeClaims(claims)), { client }).google.exchange(
    makeAnswer(),
    makeProof(),
    anyone,
  );
}

/** Why an answer that failed a check is refused, by the check's code. */
function unproven(code: string): Exchanged {
  return { ok: false, reason: `Google's answer did not pass the checks (${code}); start the sign-in again` };
}

/** What the browser is sent to Google with, by this client: the address without its query, and the query. */
function startedWith(client: KeptClient): readonly [string, Record<string, string>] {
  const asked = { challenge: 'challenge-1', state: 'state-1', nonce: 'nonce-1' };
  const url = new URL(
    makeGoogle(undefined, { client }).google.startUrl('google', 'http://127.0.0.1:63200/auth/back', asked),
  );
  return [`${url.origin}${url.pathname}`, Object.fromEntries(url.searchParams)];
}

test('the one way a copy with its own client offers is google', () => {
  assert.deepEqual(makeGoogle().google.ways(), ['google']);
});

test("the browser goes to Google with the client, the PKCE challenge, state, nonce, the three scopes, the ask which account and the company's domain, never the secret", () => {
  assert.deepEqual(startedWith(makeCopyClient()), [
    'https://accounts.google.com/o/oauth2/v2/auth',
    {
      client_id: 'client-1',
      response_type: 'code',
      redirect_uri: 'http://127.0.0.1:63200/auth/back',
      scope: 'openid email profile',
      prompt: 'select_account',
      code_challenge: 'challenge-1',
      code_challenge_method: 'S256',
      state: 'state-1',
      nonce: 'nonce-1',
      hd: 'acme.example',
    },
  ]);
});

test('a client for any account asks Google for no company', () => {
  assert.equal(startedWith(makeCopyClient({ audience: { kind: 'anyone' } }))[1]['hd'], undefined);
});

test('the code is exchanged with its verifier, the client and the address it came to, and the token checked with the key set', async () => {
  const provider = new MemoryProvider();
  const exchanged = await makeGoogle(provider).google.exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual(
    [exchanged, provider.asked],
    [
      FIRST,
      [
        {
          url: 'https://oauth2.googleapis.com/token',
          form: {
            grant_type: 'authorization_code',
            code: 'code-1',
            code_verifier: 'secret-1',
            redirect_uri: 'https://vikha.local/auth/back',
            client_id: 'client-1',
            client_secret: 'client-secret-1',
          },
        },
        { url: 'https://www.googleapis.com/oauth2/v3/certs', form: {} },
      ],
    ],
  );
});

test.each([
  ['a state of another sign-in', { state: 'state-9' }],
  ['no state', { state: '' }],
])('an answer with %s is refused before the code is spent', async (_what, over) => {
  const provider = new MemoryProvider();
  const exchanged = await makeGoogle(provider).google.exchange(makeAnswer(over), makeProof(), anyone);
  assert.deepEqual([exchanged, provider.asked], [unproven('OAUTH_INVALID_RESPONSE'), []]);
});

test.each([
  ['a nonce of another sign-in', { nonce: 'nonce-9' }, 'OAUTH_JWT_CLAIM_COMPARISON_FAILED'],
  ['no nonce', { nonce: undefined }, 'OAUTH_INVALID_RESPONSE'],
  ['another client as its audience', { aud: 'client-9' }, 'OAUTH_JWT_CLAIM_COMPARISON_FAILED'],
  ['another issuer', { iss: 'https://accounts.elsewhere.example' }, 'OAUTH_JWT_CLAIM_COMPARISON_FAILED'],
  ['an end an hour ago', { iat: NOW - 7200, exp: NOW - 3600 }, 'OAUTH_JWT_TIMESTAMP_CHECK_FAILED'],
])('a token with %s is refused', async (_what, claims, code) => {
  assert.deepEqual(await signedInAs(claims), unproven(code));
});

test('a token signed by a key that is not Google’s is refused, and no session is kept', async () => {
  const provider = new MemoryProvider();
  provider.isForged = true;
  const { google, sessions } = makeGoogle(provider);
  const exchanged = await google.exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual([exchanged, sessions.kept.size], [unproven('OAUTH_INVALID_RESPONSE'), 0]);
});

test('a token naming a key Google does not have is refused', async () => {
  const provider = new MemoryProvider();
  provider.keyId = 'key-9';
  const exchanged = await makeGoogle(provider).google.exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual(exchanged, unproven('OAUTH_KEY_SELECTION_FAILED'));
});

test('an answer that names nobody (no ID token) is refused', async () => {
  const provider = new MemoryProvider();
  provider.refusal = { status: 200, body: { access_token: 'provider-access', token_type: 'Bearer' } };
  const exchanged = await makeGoogle(provider).google.exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual(exchanged, unproven('OAUTH_INVALID_RESPONSE'));
});

test('without a sender of its own the adapter asks with the runtime’s fetch, the form in the body and none for the keys', async () => {
  const provider = new MemoryProvider();
  const bodies: unknown[] = [];
  vi.stubGlobal('fetch', (url: string, init: { readonly body?: string | URLSearchParams | null }) => {
    bodies.push(init.body?.toString().split('&')[0] ?? null);
    return provider.fetch(url, init);
  });
  const parts = makeOwnParts();
  const exchanged = await new GoogleIdentities(makeCopyClient(), parts).exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual([exchanged, bodies], [FIRST, ['redirect_uri=https%3A%2F%2Fvikha.local%2Fauth%2Fback', null]]);
});

test('Google not reached is the network’s own error', async () => {
  const lost = new TypeError('fetch failed');
  const parts = makeOwnParts();
  const google = new GoogleIdentities(makeCopyClient(), parts, () => Promise.reject(lost));
  await assert.rejects(google.exchange(makeAnswer(), makeProof(), anyone), lost);
});

test.each([
  ['another company', { hd: 'lumen.example' }],
  ['no company, whatever its email says', { hd: undefined }],
])('an account of %s is refused by a client for Acme only', async (_what, claims) => {
  assert.deepEqual(await signedInAs(claims), {
    ok: false,
    reason: 'Only accounts of acme.example may sign in to this copy',
  });
});

test('an account of another company signs in with a client for any account', async () => {
  assert.deepEqual(await signedInAs({ hd: 'lumen.example' }, makeCopyClient({ audience: { kind: 'anyone' } })), FIRST);
});

test.each([[false], [undefined]])('an email Google does not vouch for (%s) is refused', async (verified) => {
  assert.deepEqual(await signedInAs({ email_verified: verified }), {
    ok: false,
    reason: 'Google does not vouch for dana@acme.example; verify it there first',
    why: 'address not vouched for',
    account: 'dana@acme.example',
  });
});

test('an address known as another account’s is refused with a mark of its own, and the first account still gets in', async () => {
  const { google, sessions } = makeGoogle();
  await google.exchange(makeAnswer(), makeProof(), anyone);
  const parts = makeOwnParts({ sessions });
  const other = new MemoryProvider(makeClaims({ sub: 'sub-other' }));
  const refused = await new GoogleIdentities(makeCopyClient(), parts, other.fetch).exchange(
    makeAnswer(),
    makeProof(),
    anyone,
  );
  assert.deepEqual(
    [refused, (await google.exchange(makeAnswer(), makeProof(), anyone)).ok],
    [
      {
        ok: false,
        reason:
          'dana@acme.example is known here as another Google account; ask the owner of this copy to allow this one',
        why: 'address of another account',
      },
      true,
    ],
  );
});

test("Google's own reason comes back when it refuses the client or the code, in its words or its code", async () => {
  const provider = new MemoryProvider();
  const { google } = makeGoogle(provider);
  provider.refusal = {
    status: 401,
    body: { error: 'invalid_client', error_description: 'The OAuth client was not found.' },
  };
  const client = await google.exchange(makeAnswer(), makeProof(), anyone);
  provider.refusal = { status: 400, body: { error: 'invalid_grant' } };
  assert.deepEqual(
    [client, await google.exchange(makeAnswer(), makeProof(), anyone)],
    [
      { ok: false, reason: 'The OAuth client was not found.' },
      { ok: false, reason: 'invalid_grant' },
    ],
  );
});

test('Google failing is an error that names neither the secret nor the code, not a refusal', async () => {
  const provider = new MemoryProvider();
  provider.refusal = { status: 503, body: {} };
  const failed = await makeGoogle(provider)
    .google.exchange(makeAnswer(), makeProof(), anyone)
    .catch((error: unknown) => error);
  const written = inspect(failed, { depth: 9 });
  assert.deepEqual(
    [
      failed instanceof Error && [failed.message, failed.cause instanceof Error && failed.cause.name],
      written.includes('client-secret-1'),
      written.includes('code-1'),
    ],
    [['Google could not be asked (OAUTH_RESPONSE_IS_NOT_CONFORM)', 'ClientError'], false, false],
  );
});

test('a client whose secret the copy can no longer open still starts a sign-in, refuses its answer without asking Google, and keeps its sessions', async () => {
  const [provider, sessions] = [new MemoryProvider(), new MemorySessions()];
  const { google: before } = makeGoogle(provider, { sessions });
  await before.exchange(makeAnswer(), makeProof(), anyone);
  const asked = provider.asked.length;
  const { google } = makeGoogle(provider, { sessions, client: { ...makeCopyClient(), secret: () => null } });
  const [started] = startedWith({ ...makeCopyClient(), secret: () => null });
  assert.deepEqual(
    [
      ...[started, await google.exchange(makeAnswer(), makeProof(), anyone), provider.asked.length - asked],
      (await google.person('secret-1'))?.id,
    ],
    [
      'https://accounts.google.com/o/oauth2/v2/auth',
      {
        ok: false,
        reason: 'This copy can no longer read the secret of its Google client; ask its owner to enter it again',
      },
      0,
      'sub-dana',
    ],
  );
});

test('a client taken away while the person was at Google gives no session', async () => {
  const sessions = new MemorySessions();
  sessions.client = 'client-2';
  const exchanged = await makeGoogle(undefined, { sessions }).google.exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual(
    [exchanged, sessions.kept.size],
    [{ ok: false, reason: 'Signing in with Google changed on this copy meanwhile; start the sign-in again' }, 0],
  );
});

test('an address that became another account’s while the copy admitted the person gives no session', async () => {
  const { google, sessions } = makeGoogle();
  const exchanged = await google.exchange(makeAnswer(), makeProof(), () => {
    sessions.accounts.set(makeSessionPerson().email, 'sub-other');
    return Promise.resolve(null);
  });
  assert.equal(exchanged.ok ? null : exchanged.why, 'address of another account');
});

test('the copy is asked to admit the person as Google proved them, their address in lower case', async () => {
  const asked: SignedIn[] = [];
  const { google } = makeGoogle(new MemoryProvider(makeClaims({ email: 'Dana@Acme.example' })));
  await google.exchange(makeAnswer(), makeProof(), (person) => {
    asked.push(person);
    return Promise.resolve(null);
  });
  assert.deepEqual(asked, [{ ...makeSessionPerson(), emailVerified: true, ways: ['google'] }]);
});
