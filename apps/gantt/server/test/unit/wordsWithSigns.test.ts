// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Tasks found by a word typed with a sign beside it: the sign has to be there, and the word is whole without it. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { keysFound, makeFindable, makeSearched } from '../finding.ts';

test.each([
  ['after it', 'cart,', 'The gocart, a pier', 'The cart,pier'],
  ['before it', '#cart', 'The #carts of a pier', 'The pier#cart'],
])('AC1: a word typed with a sign %s is whole where letters stand beyond the sign', (_where, words, part, whole) => {
  const plan = makeSearched([
    makeFindable('HARB-1', { title: part, priority: 'high' }),
    makeFindable('HARB-2', { title: whole, priority: 'low' }),
    makeFindable('HARB-3', { title: 'The cart of a pier', priority: 'high' }),
  ]);
  assert.deepEqual(keysFound(plan, { words }), ['HARB-2', 'HARB-1']);
});
