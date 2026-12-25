// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Supabase Auth adapter over fake answers: the authorize address, the code and refresh exchanges, the person an
 * access token belongs to, the end of a session, and each refusal and failure the server can give.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SupabaseIdentities, type SupabaseAuth } from '../../src/infrastructure/supabase/identities.ts';
import type { HttpAnswer } from '../../src/infrastructure/http.ts';
import { answer, sender } from '../http.ts';
import { makeAnswer, makeAuthUser, makeGoogleAccount, makeProof } from '../signingIn.ts';

/** The local server as a container reaches it, with Google on. */
function makeAuth(): SupabaseAuth {
  return {
    browser: 'http://127.0.0.1:63221/auth/v1',
    server: 'http://auth.internal/auth/v1',
    key: 'anon-key',
    ways: ['google'],
  };
}

test('the authorize address names the provider, the way back and the s256 challenge, on the browser side', () => {
  const url = new SupabaseIdentities(makeAuth()).startUrl('google', 'https://vikha.local/auth/back', {
    challenge: 'challenge-1',
    state: 'state-1',
    nonce: 'nonce-1',
  });
  assert.equal(
    url,
    'http://127.0.0.1:63221/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fvikha.local%2Fauth%2Fback&code_challenge=challenge-1&code_challenge_method=s256&prompt=select_account',
  );
});

test('the code is exchanged with its verifier for a session, on the server side, with the key', async () => {
  const [send, asked] = sender(answer({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600 }));
  const exchanged = await new SupabaseIdentities(makeAuth(), send).exchange(
    makeAnswer(),
    makeProof({ verifier: 'verifier-1' }),
  );
  assert.deepEqual(
    [exchanged, asked.map((request) => [request.method, request.url, request.body, request.headers?.['apikey']])],
    [
      { ok: true, session: { access: 'access-1', refresh: 'refresh-1' } },
      [
        [
          'POST',
          'http://auth.internal/auth/v1/token?grant_type=pkce',
          '{"auth_code":"code-1","code_verifier":"verifier-1"}',
          'anon-key',
        ],
      ],
    ],
  );
});

test('a refused code gives the server reason, in its newer or older words', async () => {
  const newer = sender(answer({ code: 404, error_code: 'flow_state_not_found', msg: 'invalid flow state' }, 404))[0];
  const older = sender(answer({ error: 'invalid_grant', error_description: 'Invalid code' }, 400))[0];
  const bare = sender(answer('nope', 422))[0];
  const reasons = await Promise.all(
    [newer, older, bare].map((send) =>
      new SupabaseIdentities(makeAuth(), send).exchange(makeAnswer(), makeProof({ verifier: 'verifier-1' })),
    ),
  );
  assert.deepEqual(reasons, [
    { ok: false, reason: 'invalid flow state' },
    { ok: false, reason: 'Invalid code' },
    { ok: false, reason: 'The sign-in server refused the code (422)' },
  ]);
});

test('the server failing at an exchange is an error, not a refusal', async () => {
  const send = sender(answer({ msg: 'down' }, 500))[0];
  await assert.rejects(
    new SupabaseIdentities(makeAuth(), send).exchange(makeAnswer(), makeProof({ verifier: 'verifier-1' })),
    {
      name: 'HttpStatusError',
      message: 'HTTP 500 for /token',
    },
  );
});

test('an access token names its person by the full name the provider gave, else the name, else the email', async () => {
  const given = [
    makeAuthUser({ user_metadata: { full_name: 'Dana Reyes', name: 'Dana' } }),
    makeAuthUser({ id: 'person-2', email: 'omar@acme.example', user_metadata: { name: 'Omar' } }),
    makeAuthUser({ id: 'person-3', email: 'nadia@acme.example', user_metadata: undefined }),
  ];
  const people = await Promise.all(
    given.map((user) => new SupabaseIdentities(makeAuth(), sender(answer(user))[0]).person('access-1')),
  );
  assert.deepEqual(
    people.map((person) => person?.name),
    ['Dana Reyes', 'Omar', 'nadia@acme.example'],
  );
});

test('an access token names the photo, the confirmed email, the domain and the way the provider gave', async () => {
  const user = makeAuthUser(makeGoogleAccount());
  const person = await new SupabaseIdentities(makeAuth(), sender(answer(user))[0]).person('access-1');
  assert.deepEqual(person, {
    id: 'person-1',
    email: 'dana@acme.example',
    name: 'Dana Reyes',
    picture: 'https://photos.acme.example/dana.png',
    emailVerified: true,
    domain: 'acme.example',
    ways: ['google'],
  });
});

test('what a person writes into their own metadata never confirms their email or names their domain', async () => {
  const user = makeAuthUser({
    user_metadata: { full_name: 'Dana Reyes', email_verified: true, custom_claims: { hd: 'acme.example' } },
  });
  const person = await new SupabaseIdentities(makeAuth(), sender(answer(user))[0]).person('access-1');
  assert.deepEqual([person?.picture, person?.emailVerified, person?.domain], [null, false, null]);
});

test('the person is asked with the access token as a bearer', async () => {
  const [send, asked] = sender(answer(makeAuthUser()));
  await new SupabaseIdentities(makeAuth(), send).person('access-1');
  assert.deepEqual(
    asked.map((request) => [request.method, request.url, request.headers?.['Authorization']]),
    [['GET', 'http://auth.internal/auth/v1/user', 'Bearer access-1']],
  );
});

test('a token the server refuses names nobody, and its failing is an error', async () => {
  const refused = await new SupabaseIdentities(makeAuth(), sender(answer({ msg: 'session not found' }, 403))[0]).person(
    'a',
  );
  const expired = await new SupabaseIdentities(makeAuth(), sender(answer({ msg: 'expired' }, 401))[0]).person('a');
  assert.deepEqual([refused, expired], [null, null]);
  await assert.rejects(new SupabaseIdentities(makeAuth(), sender(answer({}, 503))[0]).person('a'), {
    name: 'HttpStatusError',
    message: 'HTTP 503 for /user',
  });
});

test('a refresh token is renewed into a new session, and a refused one gives none', async () => {
  const [send, asked] = sender(answer({ access_token: 'access-2', refresh_token: 'refresh-2' }));
  const renewed = await new SupabaseIdentities(makeAuth(), send).renew('refresh-1');
  const refused = await new SupabaseIdentities(makeAuth(), sender(answer({ msg: 'already used' }, 400))[0]).renew(
    'refresh-1',
  );
  assert.deepEqual(
    [renewed, refused, asked.map((request) => [request.url, request.body])],
    [
      { access: 'access-2', refresh: 'refresh-2' },
      null,
      [['http://auth.internal/auth/v1/token?grant_type=refresh_token', '{"refresh_token":"refresh-1"}']],
    ],
  );
  await assert.rejects(new SupabaseIdentities(makeAuth(), sender(answer({}, 502))[0]).renew('r'), {
    name: 'HttpStatusError',
    message: 'HTTP 502 for /token',
  });
});

test('ending a session logs out this session only, and one already gone is ended too', async () => {
  const [send, asked] = sender(answer('', 204));
  await new SupabaseIdentities(makeAuth(), send).end('access-1');
  await new SupabaseIdentities(makeAuth(), sender(answer({ msg: 'session not found' }, 403))[0]).end('access-1');
  assert.deepEqual(
    asked.map((request) => [request.method, request.url, request.headers?.['Authorization']]),
    [['POST', 'http://auth.internal/auth/v1/logout?scope=local', 'Bearer access-1']],
  );
  await assert.rejects(new SupabaseIdentities(makeAuth(), sender(answer({}, 500))[0]).end('a'), {
    name: 'HttpStatusError',
    message: 'HTTP 500 for /logout',
  });
});

/** What each call that judges a session says of this answer: `refused`, or the error it fails with. */
function judged(given: HttpAnswer): Promise<string[]> {
  const asked = new SupabaseIdentities(makeAuth(), sender(given)[0]);
  const calls = [asked.person('access-1'), asked.renew('refresh-1'), asked.end('access-1')];
  return Promise.all(calls.map((call) => call.then(() => 'refused').catch(String)));
}

/** The three calls failing with this status. */
function failing(status: number): string[] {
  return ['/user', '/token', '/logout'].map((path) => `HttpStatusError: HTTP ${String(status)} for ${path}`);
}

test('«not now» is a failure, never a refusal of the session: a timeout, a conflict, too many requests', async () => {
  const [late, busy, limited] = [
    await judged(answer({}, 408)),
    await judged(answer({}, 409)),
    await judged(answer('', 429)),
  ];
  assert.deepEqual([late, busy, limited], [failing(408), failing(409), failing(429)]);
});

test('a code that says «not now» is a failure whatever status it comes with', async () => {
  const codes = ['over_request_rate_limit', 'request_timeout', 'conflict', 'unexpected_failure'];
  const hooks = ['hook_timeout', 'hook_timeout_after_retry'];
  const said = await Promise.all(
    [...codes, ...hooks].map((code) => judged(answer({ code: 400, error_code: code }, 400))),
  );
  const failed = failing(400);
  assert.deepEqual(said, [failed, failed, failed, failed, failed, failed]);
});

test('any other 4xx refuses the session, one that gives no code or no JSON too', async () => {
  const given = [
    answer({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400),
    answer({ code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' }, 403),
    answer({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }, 400),
    answer('Not Found', 404),
  ];
  const refused = ['refused', 'refused', 'refused'];
  assert.deepEqual(await Promise.all(given.map(judged)), [refused, refused, refused, refused]);
});

test('a code refused with «not now» is told to the person with the server’s reason', async () => {
  const send = sender(answer({ code: 429, error_code: 'over_request_rate_limit', msg: 'Rate limit reached' }, 429))[0];
  const exchanged = await new SupabaseIdentities(makeAuth(), send).exchange(makeAnswer(), makeProof());
  assert.deepEqual(exchanged, { ok: false, reason: 'Rate limit reached' });
});

test('a call carries the key, asks for JSON, and names the person and the JSON it sends only when it has them', async () => {
  const [send, asked] = sender(answer({ access_token: 'access-2', refresh_token: 'refresh-2' }));
  const identities = new SupabaseIdentities(makeAuth(), send);
  await identities.renew('refresh-1');
  await identities.person('access-1').catch((error: unknown) => error);
  assert.deepEqual(
    asked.map((request) => 'body' in request),
    [true, false],
  );
  assert.deepEqual(
    asked.map((request) => request.headers),
    [
      { apikey: 'anon-key', Accept: 'application/json', 'Content-Type': 'application/json' },
      { apikey: 'anon-key', Accept: 'application/json', Authorization: 'Bearer access-1' },
    ],
  );
});

test('an answer that is not JSON where a person or a session was due is an error that says so', async () => {
  await assert.rejects(
    new SupabaseIdentities(makeAuth(), sender(answer('<html>', 200))[0]).person('a'),
    (error: unknown) =>
      error instanceof Error &&
      error.message === 'The sign-in server answered 200 without JSON' &&
      error.cause instanceof SyntaxError,
  );
});

test('the domain is the first one any identity names, and an identity naming no way adds none', async () => {
  const user = makeAuthUser(
    makeGoogleAccount({
      identities: [
        { identity_data: {} },
        { provider: 'google', identity_data: { custom_claims: { hd: 'acme.example' } } },
      ],
    }),
  );
  const person = await new SupabaseIdentities(makeAuth(), sender(answer(user))[0]).person('access-1');
  assert.deepEqual([person?.domain, person?.ways], ['acme.example', ['google']]);
});

test('the ways offered are the ones it was set up with', () => {
  assert.deepEqual(new SupabaseIdentities(makeAuth()).ways(), ['google']);
});
