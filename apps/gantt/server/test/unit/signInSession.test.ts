// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The session a browser carries, over the sign-in server in memory: what is asked of the server for one that is whole,
 * for half of one and for none.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { MemoryIdentities, unheard } from '../signingIn.ts';

/** The sign-in of Acme's copy over this server. */
async function signInOver(identities: MemoryIdentities): Promise<SignInService> {
  return new SignInService(identities, new CountingSecrets(), (await openKeptCopy()).door);
}

test('no sign-in begins by a way the copy does not offer, and the server is told of none', async () => {
  const identities = new MemoryIdentities();
  const signIn = await signInOver(identities);
  assert.deepEqual([signIn.begin('gitlab', 'https://vikha.local/auth/back'), identities.begun], [null, []]);
});

test('a dead access token with nothing to renew it by names nobody', async () => {
  const signIn = await signInOver(new MemoryIdentities());
  assert.equal(await signIn.standing({ access: 'access-9' }, unheard), null);
});

test('a session whose renewed token names nobody either is nobody’s, and the browser is told of the renewal', async () => {
  const identities = new MemoryIdentities();
  const signIn = await signInOver(identities);
  identities.person = () => Promise.resolve(null);
  const heard: string[] = [];
  const known = await signIn.standing({ refresh: 'refresh-1' }, ({ access }) => {
    heard.push(access);
  });
  assert.deepEqual([known, heard], [null, ['access-2']]);
});

test('the end of a request that carries no session asks the server for nothing', async () => {
  const identities = new MemoryIdentities();
  await (await signInOver(identities)).end({});
  assert.deepEqual(identities.ended, []);
});
