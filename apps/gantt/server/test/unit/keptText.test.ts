// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which JSON holds what the database keeps nowhere, U+0000 or half of a sign that takes two code units, and not a text
 * that only names it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { holdsUnkept } from '../../src/interface/keptText.ts';

test.each<[string, unknown, boolean]>([
  ['words without it', { comment: 'agreed', amount: 5 }, false],
  ['it alone', '\u0000', true],
  ['it among words, deep inside', { task: { criteria: ['one', 'a\u0000b'] } }, true],
  ['it in the name of a field', { 'a\u0000b': 1 }, true],
  ['the escape written out as text', { comment: 'the \\u0000 character' }, false],
  ['it after a backslash', { comment: 'a\\\u0000' }, true],
  ['another control character', { comment: 'a\u0001b' }, false],
  ['a whole emoji', { comment: 'done \u{1F680}' }, false],
  ['an emoji cut in two, its first half', { comment: 'done \u{1F680}'.slice(0, -1) }, true],
  ['the first half among words', { comment: '\uD83D go' }, true],
  ['the second half alone', { comment: '\uDE80 go' }, true],
  ['the first half twice', { comment: '\uD83D\uD83D\uDE80' }, true],
  ['the escape of a half written out as text', { comment: 'the \\ud83d escape' }, false],
])('%s', (_name, value, isHeld) => {
  assert.equal(holdsUnkept(JSON.stringify(value)), isHeld);
});

test.each<[string, string, boolean]>([
  ['a whole emoji', '"\\ud83d\\ude80"', false],
  ['a whole emoji in capitals', '"\\uD83D\\uDE80"', false],
  ['the second half after another letter', '"\\u0041\\uDE80"', true],
])('%s, each of its units sent as an escape', (_name, sent, isHeld) => {
  assert.equal(holdsUnkept(sent), isHeld);
});
