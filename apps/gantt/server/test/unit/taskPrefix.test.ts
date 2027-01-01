// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the keys of a workspace's own tasks start with: made of its address, none a connected tracker has (#28, AC1). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { sourcedOwn } from '../../src/domain/sourcedOwn.ts';
import { besideOwn, keyOrder, prefixesTaken, prefixFor, prefixOf } from '../../src/domain/taskPrefix.ts';
import { makeOwnTask, makeTold } from '../ownTasks.ts';
import { sourcedTasks } from '../support.ts';

test.each<[string, string[], string]>([
  ['acme', [], 'ACME'],
  ['lumen-works', [], 'LW'],
  ['lumen-works', ['LW'], 'LUME'],
  ['quillbrook', [], 'QUIL'],
  ['quillbrook', ['QUIL', 'QUILL'], 'QUILLB'],
  ['quillbrooks', ['QUIL', 'QUILL', 'QUILLB', 'QUILLBR', 'QUILLBRO', 'QUILLBROO', 'QUILLBROOK'], 'QUILLBROA'],
  ['quillbrooks', ['QUIL', 'QUILL', 'QUILLB', 'QUILLBR', 'QUILLBRO', 'QUILLBROO'], 'QUILLBROOK'],
  ['a', [], 'AA'],
  ['a', ['AA', 'AB'], 'AC'],
  ['a1', [], 'AA'],
  ['3-14', [], 'AA'],
  ['7th-floor-2', [], 'TF'],
  ['a-b-c-d-e-f-g-h-i-j-k-l', [], 'ABCDEFGHIJ'],
])('AC1: at the address %s, with %j taken, the keys start with %s', (address, taken, prefix) => {
  assert.equal(prefixFor(address, new Set(taken)), prefix);
});

test('AC1: when every start of two letters is taken there is still one of three', () => {
  const letters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  const two = letters.flatMap((first) => letters.map((second) => `${first}${second}`));
  const taken = new Set([...letters.map((letter) => `Q${letter}`), ...two]);
  assert.equal(prefixFor('q', taken), 'QAA');
});

test('what a key starts with is all before its last dash', () => {
  assert.deepEqual(['ACME-12', 'A-B-3', 'none'].map(prefixOf), ['ACME', 'A-B', '']);
});

test('AC1: the starts of the tasks read and of the tracker’s projects chosen are taken', () => {
  const [task] = sourcedTasks();
  assert.ok(task !== undefined);
  assert.deepEqual([...prefixesTaken([task], ['LW'])], [prefixOf(task.item.key), 'LW']);
  assert.deepEqual([...prefixesTaken([task])], [prefixOf(task.item.key)]);
  assert.deepEqual([...prefixesTaken([], 'all')], []);
});

test('a key stands in the plan by what is before its dash, then by its number, one with no number first', () => {
  assert.deepEqual(['HS-10', 'HS', 'HS-x1', 'HS-1x', 'HS-1-2'].map(keyOrder), [
    ['HS', 10],
    ['HS', 0],
    ['HS', 0],
    ['HS', 0],
    ['HS', 0],
  ]);
});

test('a tracker’s project whose keys start as those of Vikha’s own tasks is left out, and said to be once', () => {
  const [task] = sourcedTasks();
  assert.ok(task !== undefined);
  const theirs = ['ACME-1', 'ACME-7', 'AC-1'].map((key) => ({ ...task, item: { ...task.item, key } }));
  const own = sourcedOwn({ tasks: [makeTold(makeOwnTask('ACME-1'))], work: USUAL_KEPT });
  const { tasks, notes } = besideOwn(theirs, own);
  assert.deepEqual(
    tasks.map(({ item }) => item.key),
    ['AC-1'],
  );
  assert.deepEqual(notes, [
    'Tracker project not shown: ACME, since the keys of its tasks start as those of the tasks kept in Vikha do',
  ]);
  assert.deepEqual(besideOwn(theirs, []), { tasks: theirs, notes: [] });
});

test('a tracker’s task shown names no task of a project left out: that key is Vikha’s own', () => {
  const [task] = sourcedTasks();
  assert.ok(task !== undefined);
  const { item } = task;
  const theirs = [
    { ...task, item: { ...item, key: 'AC-1', parent: 'ACME-1', blocks: ['ACME-1', 'AC-2'] } },
    { ...task, item: { ...item, key: 'AC-2', parent: 'AC-1', blocks: [], blockedBy: ['AC-1', 'ACME-7'] } },
  ];
  const own = sourcedOwn({ tasks: [makeTold(makeOwnTask('ACME-1'))], work: USUAL_KEPT });
  assert.deepEqual(
    besideOwn(theirs, own).tasks.map(({ item: { parent, blocks, blockedBy } }) => ({ parent, blocks, blockedBy })),
    [
      { parent: null, blocks: ['AC-2'], blockedBy: undefined },
      { parent: 'AC-1', blocks: [], blockedBy: ['AC-1'] },
    ],
  );
});
