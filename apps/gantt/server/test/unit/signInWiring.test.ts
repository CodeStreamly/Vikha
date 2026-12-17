// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sign-in as the environment sets it up: none without a sign-in server, else the ways it names, the browser sent to
 * the address the browser reaches.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { TomlTeamFile } from '../../src/infrastructure/files.ts';
import { signInAuth, signInFor } from '../../src/wiring.ts';
import { FIXTURES } from '../support.ts';

/** The fixtures' team. */
const TEAM = new TomlTeamFile(`${FIXTURES}config.toml`);

test('a copy whose environment names no sign-in server has no sign-in', () => {
  assert.equal(signInFor({ VIKHA_SIGN_IN_WAYS: 'google' }, TEAM), null);
});

test('the ways are the comma-separated providers named, blanks dropped', () => {
  const signIn = signInFor(
    { VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1', VIKHA_SIGN_IN_WAYS: 'google, apple,' },
    TEAM,
  );
  assert.deepEqual(signIn?.ways(), ['google', 'apple']);
});

test('a sign-in starts at the address the browser reaches, whatever this server reaches it at', () => {
  const env = {
    VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1',
    VIKHA_SIGN_IN_SERVER_URL: 'http://host.docker.internal:63221/auth/v1',
    VIKHA_SIGN_IN_WAYS: 'google',
  };
  const url = signInFor(env, TEAM)?.begin('google', 'https://vikha.local/auth/back')?.url ?? '';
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
