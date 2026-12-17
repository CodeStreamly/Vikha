// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rules a client's redirect URIs, PKCE values and scope follow: HTTPS or the client's own machine, a loopback
 * redirect on any port, the S256 challenge's and the verifier's shapes, and the scope each right carries.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  AccessRefused,
  AGENT_RIGHTS,
  isChallenge,
  isRegisteredRedirect,
  isVerifier,
  redirectProblem,
  scopeOf,
} from '../../src/domain/access.ts';

test.each([
  ['https://agent.acme.example/callback', null],
  ['http://localhost:4100/callback', null],
  ['http://127.0.0.1/callback', null],
  ['http://[::1]:9000/cb', null],
  [
    'http://agent.acme.example/callback',
    'http://agent.acme.example/callback is neither HTTPS nor on the client’s own machine',
  ],
  ['https://agent.acme.example/callback#here', 'https://agent.acme.example/callback#here has a fragment'],
  ['https://agent.acme.example/callback#', 'https://agent.acme.example/callback# has a fragment'],
  ['acme agent', 'acme agent is no URL'],
  [`https://agent.acme.example/${'a'.repeat(1973)}`, null],
  [`https://agent.acme.example/${'a'.repeat(1974)}`, `https://agent.acme.example/${'a'.repeat(53)} is no URL`],
])('the redirect URI %s may be registered unless: %s', (uri, problem) => {
  assert.equal(redirectProblem(uri), problem);
});

test.each([
  ['http://localhost:4100/callback', true],
  ['http://localhost:51000/callback', true],
  ['http://localhost/callback', true],
  ['http://localhost:4100/other', false],
  ['http://127.0.0.1:4100/callback', false],
  ['https://agent.acme.example/callback', true],
  ['https://agent.acme.example:8443/callback', false],
  ['nothing', false],
  ['', false],
])('against a loopback and an HTTPS registration, the redirect %s is registered: %s', (given, isRegistered) => {
  const registered = ['http://localhost:4100/callback', 'https://agent.acme.example/callback', 'not a url'];
  assert.equal(isRegisteredRedirect(registered, given), isRegistered);
});

test('an HTTPS redirect on this machine matches only on its own port: any port is for plain HTTP', () => {
  const registered = ['https://localhost:4000/callback'];
  assert.deepEqual(
    [
      isRegisteredRedirect(registered, 'https://localhost:4000/callback'),
      isRegisteredRedirect(registered, 'https://localhost:5000/callback'),
    ],
    [true, false],
  );
});

test.each([
  ['c'.repeat(43), true],
  ['A-_9'.repeat(10) + 'abc', true],
  ['c'.repeat(42), false],
  ['c'.repeat(44), false],
  [`${'c'.repeat(42)}=`, false],
])('the challenge %s has the S256 shape: %s', (challenge, isShaped) => {
  assert.equal(isChallenge(challenge), isShaped);
});

test.each([
  ['v'.repeat(43), true],
  ['v'.repeat(128), true],
  ['a.b_c~d-'.repeat(6), true],
  ['v'.repeat(42), false],
  ['v'.repeat(129), false],
  [`${'v'.repeat(42)}+`, false],
])('the verifier %s has the PKCE shape: %s', (verifier, isShaped) => {
  assert.equal(isVerifier(verifier), isShaped);
});

test('read only is the first right and carries the scope read; read and propose carries both', () => {
  assert.deepEqual([AGENT_RIGHTS, scopeOf('read'), scopeOf('propose')], [['read', 'propose'], 'read', 'read propose']);
});

test('a refusal carries its code, its description and, when it may, the address that hands it back', () => {
  const refusals = [new AccessRefused('invalid_client', 'Unknown'), new AccessRefused('invalid_request', 'No', 'x')];
  assert.deepEqual(
    refusals.map((r) => [r.name, r.code, r.message, r.back]),
    [
      ['AccessRefused', 'invalid_client', 'Unknown', null],
      ['AccessRefused', 'invalid_request', 'No', 'x'],
    ],
  );
});
