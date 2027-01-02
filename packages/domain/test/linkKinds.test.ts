// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The kinds of links Vikha brings: what each holds, and the English words of each from either side. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LINK_KINDS, linkKindOf, linkNote, linkSaid } from '../src/linkKinds.ts';

test('AC2: there are eight kinds, each unnamed, and what one does is told by what it holds and what frees it', () => {
  const unnamed = { name: null, back: null, note: null, ready: true };
  assert.deepEqual(LINK_KINDS, [
    { id: 'startAfterEnd', ...unnamed, holds: 'start', until: 'end' },
    { id: 'startAfterStart', ...unnamed, holds: 'start', until: 'start' },
    { id: 'endAfterEnd', ...unnamed, holds: 'end', until: 'end' },
    { id: 'endAfterStart', ...unnamed, holds: 'end', until: 'start' },
    { id: 'cameFrom', ...unnamed },
    { id: 'checks', ...unnamed },
    { id: 'related', ...unnamed, same: true },
    { id: 'repeats', ...unnamed },
  ]);
});

test('AC2: each kind has an English name from either side, one alone where both sides are called the same', () => {
  assert.deepEqual(
    LINK_KINDS.map((kind) => [linkSaid(kind, 'from'), linkSaid(kind, 'to')]),
    [
      ['waits for the end of', 'holds the start of'],
      ['starts no earlier than', 'lets start'],
      ['ends no earlier than', 'holds the end of'],
      ['ends once this starts', 'lets end by starting'],
      ['grew out of', 'gave rise to'],
      ['checks', 'is checked by'],
      ['related to', 'related to'],
      ['repeats', 'is repeated by'],
    ],
  );
});

test('AC2: each kind says in English what it is for', () => {
  assert.deepEqual(LINK_KINDS.map(linkNote), [
    'It can be started once the other task is finished. Fits most often.',
    'It can be started once the other task has been started.',
    'It can be finished once the other task is finished.',
    'It can be finished once the other task has been started: the old is switched off when the new one works.',
    'Where this task came from: a bug, a question or other work.',
    'A test, a review or an acceptance of what the other task made.',
    'About the same thing, and neither waits for the other.',
    'The same thing written twice, to be done once.',
  ]);
});

test('a kind is found by its id, and none by an id nobody gave one', () => {
  assert.deepEqual(
    ['endAfterStart', 'related', 'blocks', 'toString'].map((id) => linkKindOf(id)?.id),
    ['endAfterStart', 'related', undefined, undefined],
  );
});
