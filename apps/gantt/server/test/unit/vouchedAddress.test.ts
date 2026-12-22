// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose word an address is taken on in a copy open to any Google account: Google's, for Gmail and Google Workspace
 * only; at any other address an account gets in only when it is the one already kept for it.
 *
 * @remarks
 * Google is in memory (`test/ownSignIn.ts`); nothing is sent anywhere. The clock stands at 15 Jan 2027.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Exchanged } from '../../src/application/signInPorts.ts';
import { makeEmail } from '../factories.ts';
import {
  FIRST,
  makeClaims,
  makeCopyClient,
  makeGoogle,
  makeUnvouched,
  MemoryProvider,
  MemorySessions,
  stopTheClock,
} from '../ownSignIn.ts';
import { anyone, makeAnswer, makeProof } from '../signingIn.ts';

stopTheClock();

/** What comes of this account signing in to a copy open to anyone, over the sessions it keeps. */
function signedInAs(claims: Parameters<typeof makeClaims>[0], sessions = new MemorySessions()): Promise<Exchanged> {
  const client = makeCopyClient({ audience: { kind: 'anyone' } });
  const { google } = makeGoogle(new MemoryProvider(makeClaims(claims)), { client, sessions });
  return google.exchange(makeAnswer(), makeProof(), anyone);
}

test.each([
  ['at gmail.com', { email: makeEmail('dana', 'gmail.com'), hd: undefined }],
  ['at gmail.com in capitals', { email: makeEmail('Dana', 'GMAIL.com'), hd: undefined }],
  ['of a Workspace, whatever its domain', { email: makeEmail('dana', 'lumen.example'), hd: 'acme.example' }],
])('an account %s is taken on Google’s word', async (_what, claims) => {
  assert.deepEqual(await signedInAs(claims), FIRST);
});

test.each(['acme.example', 'gmail.com.example', 'notgmail.com', 'googlemail.com'])(
  'a first sign-in of a personal account at %s, verified once, is refused with a mark of its own and keeps nothing',
  async (domain) => {
    const email = makeEmail('dana', domain);
    const sessions = new MemorySessions();
    const refused = await signedInAs({ email, hd: undefined }, sessions);
    assert.deepEqual([refused, sessions.kept.size, sessions.accounts.size], [makeUnvouched(email), 0, 0]);
  },
);

test('the very account already kept for such an address signs in; another account at it is refused as another', async () => {
  const sessions = new MemorySessions();
  sessions.accounts.set(makeEmail(), 'sub-dana');
  const [same, other] = [
    await signedInAs({ hd: undefined }, sessions),
    await signedInAs({ hd: undefined, sub: 'sub-other' }, sessions),
  ];
  assert.deepEqual([same.ok, other.ok ? null : other.why], [true, 'address of another account']);
});

test('an account kept for one address is not taken at another Google does not answer for', async () => {
  const sessions = new MemorySessions();
  sessions.accounts.set(makeEmail(), 'sub-dana');
  const moved = await signedInAs({ email: makeEmail('pat'), hd: undefined }, sessions);
  assert.deepEqual([moved, [...sessions.accounts.keys()]], [makeUnvouched(makeEmail('pat')), ['dana@acme.example']]);
});
