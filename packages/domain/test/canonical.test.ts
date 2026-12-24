// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A value as text to compare: the order of an object's keys says nothing, at any depth; all the rest of it does. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { canonical } from '../src/canonical.ts';

test('two values that differ only in the order of their keys, at any depth, read alike', () => {
  const one = { site: 'https://acme.example', ai: { on: false, sessions: 'own' }, days: [{ date: 1, name: 'a' }] };
  const other = { days: [{ name: 'a', date: 1 }], ai: { sessions: 'own', on: false }, site: 'https://acme.example' };
  assert.equal(canonical(one), canonical(other));
});

test('another value, a key more, another order of a list and an empty value each read otherwise', () => {
  const values = [{ on: [1, 2] }, { on: [2, 1] }, { on: [1, 2], off: null }, { on: null }, {}, null];
  assert.equal(new Set(values.map(canonical)).size, 6);
});

test('a list stays a list, and a key that holds nothing reads as one that is not there', () => {
  assert.equal(canonical({ on: [2, 1], logo: undefined, name: 'Acme' }), '{"name":"Acme","on":[2,1]}');
});
