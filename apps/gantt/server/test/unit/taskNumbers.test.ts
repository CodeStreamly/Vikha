// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** How the tasks kept in Vikha are numbered: by the key of their project, else by the workspace's own start (#816). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { goneElsewhere, type OwnTask } from '../../src/domain/ownTasks.ts';
import {
  counterFor,
  counterOf,
  keyNext,
  keysNext,
  renumbered,
  type StartCounter,
} from '../../src/domain/taskNumbers.ts';
import { makeOwnTask } from '../ownTasks.ts';

/** A counter of `HB`, a project's, unless told otherwise. */
const makeCounter = (over: Partial<StartCounter> = {}): StartCounter => ({
  ...{ prefix: 'HB', next: 1, isShared: false },
  ...over,
});

/** The workspace's own counter. */
const SHARED = makeCounter({ prefix: 'ACME', next: 5, isShared: true });

/** The counter the next task of «Harbor» takes, its key this, beside these counters, tasks and starts of a tracker. */
function nextOf(
  key: string | null,
  counters: readonly StartCounter[],
  { tasks = [], tracker = [] }: { readonly tasks?: readonly OwnTask[]; readonly tracker?: readonly string[] } = {},
): StartCounter {
  const projects = new Map([
    ['harbor', key],
    ['quay', 'ACM'],
  ]);
  const beside = { address: 'acme', tracker: new Set(tracker) };
  return counterFor({ counters, held: { tasks, projects } }, 'harbor', beside);
}

test('AC1: a project with a key is numbered from 1 by it, and goes on from where its numbers went', () => {
  assert.deepEqual(nextOf('HB', [SHARED]), makeCounter());
  assert.deepEqual(nextOf('HB', [SHARED, makeCounter({ next: 4 })]), makeCounter({ next: 4 }));
});

test('AC6: a project with no key is numbered by the workspace’s own start, made once of its address', () => {
  assert.deepEqual(nextOf(null, [makeCounter(), SHARED]), SHARED);
  assert.deepEqual(nextOf(null, []), makeCounter({ prefix: 'ACME', isShared: true }));
  assert.deepEqual(nextOf(null, [], { tracker: ['ACME'] }).prefix, 'ACMEA');
  assert.deepEqual(nextOf('ACME', [makeCounter({ prefix: 'ACME' })]), makeCounter({ prefix: 'ACME' }));
});

test('AC6: the workspace’s own start is none a project has or its tasks had', () => {
  const tasks = [makeOwnTask('ACME-1', { project: 'quay' })];
  assert.equal(nextOf(null, [], { tasks }).prefix, 'ACMEA');
  const projects = new Map([
    ['harbor', null],
    ['quay', 'ACME'],
  ]);
  const beside = { address: 'acme', tracker: new Set<string>() };
  assert.equal(counterFor({ counters: [], held: { tasks: [], projects } }, 'harbor', beside).prefix, 'ACMEA');
});

test('AC6: a code from before that is a key numbers the next tasks only where no other task is called so', () => {
  const [own, others] = ['harbor', 'quay'].map((project) => makeOwnTask('HB-1', { project }));
  assert.ok(own !== undefined && others !== undefined);
  assert.equal(nextOf('HB', [SHARED], { tasks: [own] }).prefix, 'HB');
  assert.deepEqual(nextOf('HB', [SHARED], { tasks: [others] }), SHARED);
  assert.deepEqual(nextOf('HB', [SHARED, makeCounter({ prefix: 'ACM' })], { tasks: [others] }), SHARED);
  assert.deepEqual(nextOf('HB', [SHARED], { tracker: ['HB'] }), SHARED);
  assert.deepEqual(nextOf('HB', [SHARED, makeCounter()], { tracker: ['HB'] }), makeCounter());
  const shared = makeOwnTask('ACME-1', { project: 'quay' });
  assert.deepEqual(nextOf('ACME', [SHARED], { tasks: [shared] }), SHARED);
});

test('the next keys follow each other, and their numbers are never given again', () => {
  assert.deepEqual(keyNext(makeCounter({ next: 3 })), { key: 'HB-3', counter: makeCounter({ next: 4 }) });
  const called = [
    ['Cart', 'HB-3'],
    ['Checkout', 'HB-4'],
  ];
  assert.deepEqual(keysNext(makeCounter({ next: 3 }), ['Cart', 'Checkout']), {
    called,
    counter: makeCounter({ next: 5 }),
  });
  assert.deepEqual(counterOf([makeCounter({ next: 5 })], 'HB', true), makeCounter({ next: 5, isShared: true }));
});

/** The keys these tasks, each by its keys now and before, get under the counter, and the number after them. */
function anew(tasks: readonly (readonly string[])[], over: Partial<StartCounter> = {}): unknown {
  const own = tasks.map(([key = '', ...formerKeys]) => ({ key, formerKeys, project: 'harbor' }));
  const { called, counter } = renumbered(own, makeCounter(over));
  assert.deepEqual(
    called.map(([task]) => task),
    own,
  );
  return [called.map(([, key]) => key), counter.next];
}

test('AC3: each task keeps its number under another key where it is free, and takes the next one otherwise', () => {
  assert.deepEqual(anew([['ACME-2'], ['ACME-7'], ['OLD-2']]), [['HB-2', 'HB-7', 'HB-8'], 9]);
  assert.deepEqual(anew([['ACME-2'], ['ACME-7']], { next: 5 }), [['HB-8', 'HB-7'], 9]);
  assert.deepEqual(anew([], { next: 5 }), [[], 5]);
});

test('AC3: a key taken back gives each task the number it had there, the last of several', () => {
  assert.deepEqual(
    anew(
      [
        ['ACME-9', 'HB-1', 'HB-3'],
        ['ACME-1', 'HB-2'],
      ],
      { next: 4 },
    ),
    [['HB-3', 'HB-2'], 4],
  );
  assert.deepEqual(anew([['HB-1'], ['ACME-1']], { next: 2 }), [['HB-1', 'HB-2'], 3]);
});

test('AC5: the tasks a change sends elsewhere are those that stood in another project before it', () => {
  const held = ['ACME-1', 'ACME-2'].map((key) => makeOwnTask(key));
  const written = [makeOwnTask('ACME-1', { project: 'pier' }), makeOwnTask('ACME-2'), makeOwnTask('ACME-3')];
  const over = { tasks: held, projects: new Map<string, string | null>(), work: { statuses: [], types: [] } };
  assert.deepEqual(goneElsewhere(over, { tasks: written }), [written[0]]);
});
