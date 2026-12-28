// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The key suggested for a project from its name: its words' first characters, or the first of its only word, in Latin
 * capitals and digits whatever alphabet the name is in.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { keyFrom, latinIn } from '../src/index.ts';

/** The text of these code points, for a name in an alphabet the repository holds no letter of. */
const written = (...codes: number[]): string => String.fromCodePoint(...codes);

/** What is suggested for each of these names. */
const suggested = (...names: string[]): string[] => names.map(keyFrom);

test('#816 AC1: several words give the first character of each, four of them at most', () => {
  assert.deepEqual(suggested('Harbor site', 'Site 2026', 'one two three four five', 'Harbor-site'), [
    'HS',
    'S2',
    'OTTF',
    'HS',
  ]);
});

test('#816 AC1: one word gives its first four characters', () => {
  assert.deepEqual(suggested('Harbor', 'Go', 'site2'), ['HARB', 'GO', 'SITE']);
});

test('#816 AC1: a key starts with a letter, so the digits a name starts with are passed over', () => {
  assert.deepEqual(suggested('2026 Site', '3D models', '20 26 Harbor site'), ['SITE', 'DM', 'HS']);
});

test('#816 AC1: a mark on a letter is dropped, and never parts a word', () => {
  assert.deepEqual(suggested('École', 'Zürich Büro'), ['ECOL', 'ZB']);
});

test('#816 AC1: a name with fewer than two letters or digits to take suggests nothing', () => {
  assert.deepEqual(suggested('', 'A', '2026', '«—»', written(0x3b1, 0x3b2)), ['', '', '', '', '']);
});

test('#816 AC1: a letter the rule has no Latin one for parts the words', () => {
  assert.deepEqual(suggested('Straße', written(0x61, 0x463, 0x62)), ['SE', 'AB']);
});

test('#816 AC1: a Cyrillic name is suggested in Latin letters, each letter by the table', () => {
  const letters = Array.from({ length: 32 }, (_, place) => written(0x61, 0x430 + place));
  const spelled = letters.map((name) => keyFrom(name).slice(1).toLowerCase());
  const latin = 'b v g d e zh z i i k l m n o p r s t u f kh ts ch sh shc  y  e iu ia'.split(' ');
  assert.deepEqual(spelled, ['a', ...latin]);
  const more = [0x451, 0x454, 0x456, 0x457, 0x491].map((code) => keyFrom(written(0x61, code)));
  assert.deepEqual(more, ['AE', 'AIE', 'AI', 'AI', 'AG']);
});

test('#816 AC1: a Cyrillic name reads the same in capitals, and with its marks written apart', () => {
  const [small, large, apart] = [written(0x439, 0x43e), written(0x419, 0x41e), written(0x438, 0x306, 0x43e)];
  assert.deepEqual(suggested(small, large, apart), ['IO', 'IO', 'IO']);
});

test('#816 AC1: a key may take every letter and digit of a name, from its first letter on', () => {
  assert.deepEqual(['2026 Harbor-site 2', 'École', '7'].map(latinIn), ['HARBORSITE2', 'ECOLE', '']);
});
