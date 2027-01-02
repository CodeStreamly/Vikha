// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Tasks found by words: where a word is looked for, how it is compared, and which of those that hold it come first. */
import assert from 'node:assert/strict';
import type { GanttItem } from '@vikha/domain';
import { test } from 'vitest';
import { tasksFound } from '../../src/domain/tasksFound.ts';
import { keysFound, makeFindable, makeSearched, makeWritten } from '../finding.ts';

/** One task that says «Harbour pilot» here alone, by where. */
const SAID_IN: readonly (readonly [string, Partial<GanttItem>])[] = [
  ['its title', { title: 'Call the Harbour pilot' }],
  ['a label', { labels: ['Launch', 'Harbour pilot'] }],
  ['a criterion', { criteria: ['A card is charged', 'The harbour pilot is told'] }],
  ['its description', { description: 'Ask the HARBOUR PILOT first' }],
  ['a comment', { comments: [makeWritten('Ready?'), makeWritten('The harbour pilot said yes')] }],
];

test.each(SAID_IN)('AC1: a task is found by the words of %s, one that lacks a word of them is not', (_where, over) => {
  const plan = makeSearched([makeFindable('HARB-1'), makeFindable('HARB-2', over)]);
  assert.deepEqual(
    ['harbour pilot', 'pilot', 'harbour crane'].map((words) => keysFound(plan, { words })),
    [['HARB-2'], ['HARB-2'], []],
  );
});

test.each<[string, string, string, boolean]>([
  ['in any case', 'CHECKOUT', 'The checkout page', true],
  ['as a part of a word', 'check', 'The checkout page', true],
  ['with its signs as they stand', 'sign-in', 'The sign-in page', true],
  ['not with other signs', 'sign-in', 'The sign in page', false],
  ['a letter with its mark typed as two signs', 'cafe\u0301', 'Menu of the Caf\u00e9', true],
  ['a letter with its mark typed as one', 'caf\u00e9', 'Menu of the Cafe\u0301', true],
  ['a capital whose small letter is two signs', '\u01f0', 'J\u030cava', true],
  ['a sign that stands for letters', 'tel', 'A \u2121 of the pier', true],
  ['a letter that is not the same without its mark', 'cafe', 'Menu of the Caf\u00e9', false],
  ['not by another letter of the same capital', '\u0131s\u0131', 'The isi line', false],
])('AC1: a word is found %s', (_how, words, title, isFound) => {
  const plan = makeSearched([makeFindable('HARB-1', { title })]);
  assert.deepEqual(keysFound(plan, { words }), isFound ? ['HARB-1'] : []);
});

test('AC1: two words may be in two places of a task, never in two tasks', () => {
  const plan = makeSearched([
    makeFindable('HARB-1', { title: 'Cart' }),
    makeFindable('HARB-2', { title: 'Cart', comments: [makeWritten('Waiting for the pier')] }),
    makeFindable('HARB-3', { title: 'Pier' }),
  ]);
  assert.deepEqual(keysFound(plan, { words: '  pier\n cart ' }), ['HARB-2']);
});

test('AC1: a key it has or had finds a task, a part of a key finds none', () => {
  const plan = makeSearched([makeFindable('HARB-1'), makeFindable('PIER-4', { formerKeys: ['HARB-12'] })]);
  assert.deepEqual(
    ['harb-1', 'Harb-12', 'harb', '4'].map((words) => keysFound(plan, { words })),
    [['HARB-1'], ['PIER-4'], [], []],
  );
});

test('AC1: the key comes first, then the title, a label, a criterion, the description and a comment', () => {
  const word = 'cart-9';
  const plan = makeSearched([
    makeFindable('HARB-1', { comments: [makeWritten(word)], priority: 'high' }),
    makeFindable('HARB-2', { description: word }),
    makeFindable('HARB-3', { criteria: [word] }),
    makeFindable('HARB-4', { labels: [word] }),
    makeFindable('HARB-5', { title: word }),
    makeFindable('CART-9', { priority: 'low' }),
  ]);
  assert.deepEqual(keysFound(plan, { words: word }), ['CART-9', 'HARB-5', 'HARB-4', 'HARB-3', 'HARB-2', 'HARB-1']);
});

test('AC1: in one place a whole word comes before a part of one, and a part in a closer place before both', () => {
  const plan = makeSearched([
    makeFindable('HARB-1', { labels: ['The carts'], priority: 'high' }),
    makeFindable('HARB-2', { labels: ['Carts', 'A (cart)'] }),
    makeFindable('HARB-3', { labels: ['The cart9'], priority: 'high' }),
    makeFindable('HARB-4', { labels: ['The cart\u0301'], priority: 'high' }),
    makeFindable('HARB-5', { title: 'Carts', priority: 'low' }),
  ]);
  assert.deepEqual(keysFound(plan, { words: 'cart' }), ['HARB-5', 'HARB-2', 'HARB-1', 'HARB-3', 'HARB-4']);
});

test('AC1: a word said with a sign beside it is whole without that sign', () => {
  const plan = makeSearched([
    makeFindable('HARB-1', { title: 'Handcart, pier', priority: 'high' }),
    makeFindable('HARB-2', { title: 'Cart, pier' }),
  ]);
  assert.deepEqual(keysFound(plan, { words: 'cart,' }), ['HARB-2', 'HARB-1']);
});

test('AC1: of several words each counts by its own closest place, and all of them together', () => {
  const plan = makeSearched([
    makeFindable('HARB-1', { title: 'Cart', comments: [makeWritten('pier')] }),
    makeFindable('HARB-2', { title: 'Cart', description: 'pier', comments: [makeWritten('cart pier')] }),
    makeFindable('HARB-3', { title: 'Cart of the pier', priority: 'low' }),
    makeFindable('HARB-4', { criteria: ['Cart of the pier'], priority: 'low' }),
  ]);
  assert.deepEqual(keysFound(plan, { words: 'cart pier' }), ['HARB-3', 'HARB-2', 'HARB-1', 'HARB-4']);
});

test('AC1: of two as close the one of the higher priority comes first, then the older', () => {
  const made = (key: string, priority: 'high' | 'normal', created: string): GanttItem =>
    makeFindable(key, { priority, created });
  const plan = makeSearched([
    made('HARB-1', 'normal', '2026-11-03'),
    made('HARB-2', 'normal', '2026-11-02'),
    made('HARB-3', 'high', '2026-11-04'),
  ]);
  assert.deepEqual(keysFound(plan, { words: 'checkout' }), ['HARB-3', 'HARB-2', 'HARB-1']);
});

test('AC1: the words no task has are told as they were said, each once, whatever else is asked', () => {
  const plan = makeSearched([makeFindable('HARB-1'), makeFindable('HARB-2', { title: 'Cart' })]);
  const missing = (words: string): readonly string[] =>
    tasksFound(plan, { words, statuses: ['Done'] }, { skip: 0, limit: 20 }).missing;
  assert.deepEqual([missing('Mooring Cart Dock MOORING'), missing('cart checkout')], [['Mooring', 'Dock'], []]);
});
