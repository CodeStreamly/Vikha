// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the adapter that signs a copy's people in with its own Google client names a person Google gives no name.
 *
 * @remarks
 * Google is in memory (`test/ownSignIn.ts`); nothing is sent anywhere. The clock stands at 15 Jan 2027.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeClaims, makeGoogle, makeSessionPerson, MemoryProvider, stopTheClock } from '../ownSignIn.ts';
import { makeAnswer, makeProof } from '../signingIn.ts';

stopTheClock();

test('a person Google names by nothing, or by spaces alone, is named by their address', async () => {
  const names: string[] = [];
  for (const name of [undefined, '', '  ']) {
    const { google } = makeGoogle(new MemoryProvider(makeClaims({ name })));
    await google.exchange(makeAnswer(), makeProof(), (person) => {
      names.push(person.name);
      return Promise.resolve(null);
    });
  }
  const { email } = makeSessionPerson();
  assert.deepEqual(names, [email, email, email]);
});
