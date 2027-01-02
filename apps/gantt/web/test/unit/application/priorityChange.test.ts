// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** One change of the priorities, the workspace's or a project's, from what GanttApp tells to what the server is asked. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_PRIORITIES } from '@vikha/domain';
import { makeChoice, makePriority, makeWorkStatus } from '@vikha/domain/testing';
import { givingAsked } from '../../../src/application/priorityChange.ts';
import type { WindowWork, WindowWorkChange } from '../../../src/application/windowWork.ts';
import { workAsked } from '../../../src/application/workChange.ts';
import { makeKeptLists } from '../../workLists.ts';

/** What is asked of the server for this change of the priorities, the lists having these after it. */
function askedFor(
  change: Omit<WindowWorkChange, 'list' | 'comment' | 'summary'>,
  lists: Partial<WindowWork> = {},
): unknown {
  const told = { list: 'priorities', comment: '', summary: 's', ...change } as const;
  return workAsked({ ...makeKeptLists(), ...lists }, told);
}

/** The starting priorities with this one after them. */
function makeWith(priority = makePriority()): Pick<WindowWork, 'priorities'> {
  return { priorities: [...USUAL_PRIORITIES.priorities, priority] };
}

void test('AC1: an added priority is asked for by what it says, and as the one a new task gets only where the person said so', () => {
  const added = makeWith(makePriority({ id: 'p1', name: 'Prépa'.normalize('NFD') }));
  const lists = { ...added, priority: 'p1' };
  const entry = { name: 'Prépa'.normalize('NFC'), color: 'red', note: 'The shop cannot sell' };
  assert.deepEqual(
    [
      askedFor({ action: 'priority.add', id: 'p1', seen: null }, lists),
      askedFor({ action: 'priority.add', id: 'p1', seen: null, first: true }, lists),
    ],
    [
      { action: 'priority.add', entry },
      { action: 'priority.add', entry: { ...entry, first: true } },
    ],
  );
});

void test('AC1: a changed priority carries what it was as its form was opened on it', () => {
  const was = makePriority();
  const [seen, lists] = [{ ...was, used: 2 }, makeWith(makePriority({ name: null, color: 'blue', note: null }))];
  assert.deepEqual(askedFor({ action: 'priority.edit', id: was.id, seen }, lists), {
    action: 'priority.edit',
    was,
    entry: { name: null, color: 'blue', note: null },
  });
});

void test('AC1: a move is asked for as the ids after it over the ids before it', () => {
  const [order, seen] = [
    ['low', 'high', 'normal'],
    ['high', 'normal', 'low'],
  ];
  assert.deepEqual(askedFor({ action: 'priority.move', id: 'low', order, seen }), {
    action: 'priority.move',
    order: ['low', 'high', 'normal'],
    seen: ['high', 'normal', 'low'],
  });
});

void test('AC4: a removal carries what goes, where its tasks go, how many were told and what each was told to get', () => {
  const was = makePriority();
  const shown = { each: { 'LUM-2': { to: 'low', state: 'cut' } }, seen: ['LUM-1', 'LUM-2'] };
  const change = { action: 'priority.remove', id: was.id, was } as const;
  const said = { action: 'priority.remove', was };
  assert.deepEqual(
    [askedFor({ ...change, to: 'high', n: 2, ...shown }), askedFor({ ...change, to: 'high', n: 0 }), askedFor(change)],
    [
      { ...said, to: 'high', n: 2, each: { 'LUM-2': { to: 'low' } }, seen: ['LUM-1', 'LUM-2'] },
      { ...said, to: 'high', n: 0 },
      { ...said, to: null, n: 0 },
    ],
  );
});

void test('nothing is asked for a priority the lists do not hold, or a change that does not say what was there', () => {
  const [id, lists, order] = ['critical', makeWith(), ['low', 'high', 'normal']];
  const unlisted = { list: 'priorities', comment: '', summary: 's' } as const;
  const asked = [
    askedFor({ action: 'priority.add', id: 'nowhere', seen: null }),
    workAsked({ statuses: [], types: [] }, { action: 'priority.add', id, ...unlisted }),
    askedFor({ action: 'priority.edit', id, seen: null }, lists),
    askedFor({ action: 'priority.edit', id, seen: makeWorkStatus() }, lists),
    askedFor({ action: 'priority.edit', id, seen: order }, lists),
    askedFor({ action: 'priority.move', id, order }),
    askedFor({ action: 'priority.move', id, seen: order }),
    askedFor({ action: 'priority.move', id, order, seen: makePriority() }),
    askedFor({ action: 'priority.remove', id, n: 0 }),
    askedFor({ action: 'priority.remove', id, was: makeWorkStatus(), n: 0 }),
  ];
  assert.deepEqual(
    asked,
    Array.from({ length: 10 }, () => null),
  );
});

void test('AC2: a project’s choice is asked for over the one it had, with where the tasks of each left out go', () => {
  const choice = makeChoice({ notes: { high: 'The client waits' } });
  const seen = makeChoice({ ids: ['high'], first: 'high' });
  const told = { asks: 1, each: { 'LUM-2': { to: 'low', state: 'cut' } }, seen: ['LUM-1', 'LUM-2'] };
  const moves = [
    { from: 'normal', to: 'high', n: 2, ...told },
    { from: 'critical', to: 'low' },
  ];
  assert.deepEqual(givingAsked({ ...choice, ...{ extra: 1 } }, { seen, moves }), {
    action: 'priority.give',
    seen,
    priorities: choice,
    moves: [
      { from: 'normal', to: 'high', n: 2, each: { 'LUM-2': { to: 'low' } }, seen: ['LUM-1', 'LUM-2'] },
      { from: 'critical', to: 'low', n: 0 },
    ],
  });
});

void test('AC2: a project given all of the workspace’s again says so, as one that had no choice of its own does', () => {
  const all = { action: 'priority.give', seen: null, priorities: null, moves: [] };
  assert.deepEqual([givingAsked(null, { seen: null }), givingAsked(undefined, {})], [all, all]);
});

void test('a set of types and statuses given to a project is no choice of its priorities, nor are its tasks’ moves', () => {
  const kinds = { kind: 'task', toKind: 'bug' };
  const move = { project: 'acme', ...kinds, state: null, toState: null };
  assert.deepEqual(givingAsked(null, { seen: 'set-1', moves: [move, { from: 'normal', to: 'high' }] }), {
    action: 'priority.give',
    seen: null,
    priorities: null,
    moves: [{ from: 'normal', to: 'high', n: 0 }],
  });
});
