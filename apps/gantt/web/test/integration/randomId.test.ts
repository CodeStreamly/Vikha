// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** An id the page gives what it makes: a UUID of version 4, another each time, made without `crypto.randomUUID`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomId } from '../../src/infrastructure/randomId.ts';

void test('an id is a UUID of version 4 made of the random bytes', (t) => {
  t.mock.method(crypto, 'getRandomValues', (bytes: Uint8Array) => bytes.map((_, at) => at));
  assert.equal(randomId(), '00010203-0405-4607-8809-0a0b0c0d0e0f');
});

void test('an id is given over http too, and no two are the same', (t) => {
  t.mock.method(crypto, 'randomUUID', () => {
    throw new Error('not over http');
  });
  const ids = Array.from({ length: 50 }, randomId);
  assert.equal(new Set(ids).size, 50);
  assert.deepEqual(
    ids.filter((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u.test(id)),
    [],
  );
});
