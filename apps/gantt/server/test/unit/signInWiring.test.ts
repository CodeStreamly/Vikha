// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sign-in as the environment sets it up: none without a sign-in server, else the ways it names, the browser sent to
 * the address the browser reaches.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { signInAuth, signInFor } from '../../src/copySignIn.ts';
import type { Door } from '../../src/application/signInPorts.ts';
import { openKeptCopy } from '../copying.ts';
import { MemoryIdentities } from '../signingIn.ts';

/** The door of a copy holding a workspace with the fixtures' team. */
async function door(): Promise<Door> {
  return (await openKeptCopy()).door;
}

test('a copy whose environment names no sign-in server has no sign-in', async () => {
  assert.equal(signInFor({ VIKHA_SIGN_IN_WAYS: 'google' }, await door()), null);
});

test('a copy with no sign-in server signs in with its own client; one whose environment names a server, with that', async () => {
  const own = new MemoryIdentities();
  const env = { VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1', VIKHA_SIGN_IN_WAYS: 'apple' };
  const [byOwn, byServer] = [signInFor({}, await door(), own), signInFor(env, await door(), own)];
  assert.deepEqual([byOwn?.ways(), byServer?.ways()], [['google'], ['apple']]);
});

test('the ways are the comma-separated providers named, blanks dropped', async () => {
  const signIn = signInFor(
    { VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1', VIKHA_SIGN_IN_WAYS: 'google, apple,' },
    await door(),
  );
  assert.deepEqual(signIn?.ways(), ['google', 'apple']);
});

test('a sign-in starts at the address the browser reaches, whatever this server reaches it at', async () => {
  const env = {
    VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1',
    VIKHA_SIGN_IN_SERVER_URL: 'http://host.docker.internal:63221/auth/v1',
    VIKHA_SIGN_IN_WAYS: 'google',
  };
  const url = signInFor(env, await door())?.begin('google', 'https://vikha.local/auth/back')?.url ?? '';
  assert.equal(url.split('?')[0], 'http://127.0.0.1:63221/auth/v1/authorize');
});

test('this server reaches the sign-in server where the browser does, unless told another address, with the key given', () => {
  const env = { VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1', VIKHA_SIGN_IN_WAYS: 'google' };
  const inside = { ...env, VIKHA_SIGN_IN_SERVER_URL: 'http://auth.internal/auth/v1', VIKHA_SIGN_IN_KEY: 'anon-key' };
  assert.deepEqual(
    [signInAuth(env), signInAuth(inside)],
    [
      {
        browser: 'http://127.0.0.1:63221/auth/v1',
        server: 'http://127.0.0.1:63221/auth/v1',
        key: '',
        ways: ['google'],
      },
      {
        browser: 'http://127.0.0.1:63221/auth/v1',
        server: 'http://auth.internal/auth/v1',
        key: 'anon-key',
        ways: ['google'],
      },
    ],
  );
});
