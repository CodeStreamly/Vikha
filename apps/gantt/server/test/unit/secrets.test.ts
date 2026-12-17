// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The secrets a client is given are random and kept as SHA-256; the PKCE challenge is RFC 7636's own example; the
 * clock counts whole seconds.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { NodeSecrets, SystemMoment } from '../../src/infrastructure/secrets.ts';

test('the challenge of RFC 7636 Appendix B’s verifier is the one the RFC gives', () => {
  assert.equal(
    new NodeSecrets().challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  );
});

test('a digest is the SHA-256 in hex', () => {
  assert.equal(new NodeSecrets().digest('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('two secrets differ and each is 43 base64url characters; two ids differ and are UUIDs', () => {
  const secrets = new NodeSecrets();
  const [first, second, one, two] = [secrets.secret(), secrets.secret(), secrets.id(), secrets.id()];
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
  assert.deepEqual(
    [/^[A-Za-z0-9_-]{43}$/u.test(first), first === second, uuid.test(one), one === two],
    [true, false, true, false],
  );
});

test('now is whole seconds within the second Date gives', () => {
  const before = Math.floor(Date.now() / 1000);
  const now = new SystemMoment().seconds();
  assert.deepEqual([Number.isInteger(now), now - before <= 1 && now >= before], [true, true]);
});
