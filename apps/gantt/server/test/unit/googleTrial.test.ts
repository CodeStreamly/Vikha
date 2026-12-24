// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Google asked about a client on trial with a made-up code: only a client it does not know is refused. */
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { test } from 'vitest';
import { GoogleTrial } from '../../src/infrastructure/google/trial.ts';
import { MemoryProvider, stopTheClock } from '../ownSignIn.ts';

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

/** What the client is refused with by a provider that answers so. */
function refusedBy(refusal: { readonly status: number; readonly body: unknown }): Promise<string | null> {
  const provider = new MemoryProvider();
  provider.refusal = refusal;
  return new GoogleTrial(CLIENT, REGISTERED, provider.fetch).refusedClient();
}

test('Google is asked at its token endpoint with the id, the secret and the registered address', async () => {
  const provider = new MemoryProvider();
  provider.refusal = REFUSALS.code;
  await new GoogleTrial(CLIENT, REGISTERED, provider.fetch).refusedClient();
  const [asked] = provider.asked;
  assert.deepEqual(
    [provider.asked.length, asked?.url, asked?.form['client_id'], asked?.form['client_secret']],
    [1, 'https://oauth2.googleapis.com/token', 'client-2', 'client-secret-2'],
  );
  assert.deepEqual([asked?.form['grant_type'], asked?.form['redirect_uri']], ['authorization_code', REGISTERED]);
});

test('a client Google does not know is refused with its sentence, or its code when it says none', async () => {
  const said = [await refusedBy(REFUSALS.unknown), await refusedBy(REFUSALS.bare)];
  assert.deepEqual(said, ['The OAuth client was not found.', 'invalid_client']);
});

test('a client whose made-up code alone is refused is one Google knows', async () => {
  assert.equal(await refusedBy(REFUSALS.code), null);
});

test('Google away is an error that holds no secret, and so is an answer that is not its own', async () => {
  const away = new GoogleTrial(CLIENT, REGISTERED, () => Promise.reject(new TypeError('fetch failed')));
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
