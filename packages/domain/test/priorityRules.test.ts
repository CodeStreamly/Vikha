// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rules of a workspace's priorities: what is wrong with one, which a project works with and gives to a new task,
 * which a task takes where its own is not worked with, and the list and a project's choice after a change.
 *
 * @remarks
 * Acme's list is the three every workspace starts with and «Critical» after them, so its place, not its name, says
 * that it comes last.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PriorityChoice, WorkPriorities } from '../src/priorities.ts';
import {
  choiceProblem,
  choiceTrimmed,
  choiceWithout,
  fitPriority,
  nearPriority,
  prioritiesOrdered,
  prioritiesThere,
  priorityOf,
  priorityProblem,
  priorityWith,
  priorityWithout,
  priorityWord,
  USUAL_PRIORITIES,
} from '../src/priorityRules.ts';
import { makeChoice, makePriority, makeRanked } from './workLists.ts';

/** Forty characters, each of two UTF-16 units: as long as a name may be. */
const LONGEST = '🦊'.repeat(40);

/** The ids of a list with the one a new task gets. */
const idsOf = ({ priorities, priority }: WorkPriorities): (string | string[])[] => [
  priorities.map(({ id }) => id),
  priority,
];

test('#808 AC1: a workspace starts with High, Normal and Low, not named by it, and a new task is Normal', () => {
  assert.deepEqual(USUAL_PRIORITIES, {
    priorities: [
      { id: 'high', name: null, color: 'red', note: null },
      { id: 'normal', name: null, color: 'grey', note: null },
      { id: 'low', name: null, color: 'grey', note: null },
    ],
    priority: 'normal',
  });
});

test.each([
  ['a new one with a name of its own', { id: null, name: 'Later', note: null }, {}],
  ['the longest name and the longest note', { id: null, name: ` ${LONGEST} `, note: 'n'.repeat(200) }, {}],
  ['itself renamed in other letters', { id: 'critical', name: 'CRITICAL', note: null }, {}],
  ['a starting one that keeps no name of its own', { id: 'high', name: null, note: null }, {}],
  ['a starting one called by its own word', { id: 'high', name: 'High', note: null }, {}],
  ['a new one with no name', { id: null, name: null, note: null }, { name: 'empty' }],
  ['one of the workspace with its name taken off', { id: 'critical', name: null, note: null }, { name: 'empty' }],
  ['a starting one named by spaces', { id: 'high', name: ' ', note: null }, { name: 'empty' }],
  ['a name one character too long', { id: null, name: `${LONGEST}a`, note: null }, { name: 'long' }],
  ['the name of another in other letters', { id: null, name: ' critical ', note: null }, { name: 'taken' }],
  ['the word of a starting one nobody renamed', { id: null, name: 'Normal', note: null }, { name: 'taken' }],
  ['a note one character too long', { id: null, name: 'Later', note: 'n'.repeat(201) }, { note: 'long' }],
  ['neither', { id: null, name: '', note: 'n'.repeat(201) }, { name: 'empty', note: 'long' }],
] as const)('#808 AC5: %s is kept or refused with what is wrong', (_, draft, wrong) => {
  assert.deepEqual(priorityProblem(makeRanked(), draft), wrong);
});

test('#808 AC5: the word of a starting one that was renamed is free again', () => {
  const work = priorityWith(makeRanked(), { id: 'high', name: 'Urgent', color: 'red', note: null }, false);
  assert.deepEqual(priorityProblem(work, { id: null, name: 'High', note: null }), {});
});

test.each([
  ['the next one after it', 'high', undefined, 'normal'],
  ['the last one before it when none is after', 'critical', undefined, 'low'],
  ['the next of those allowed', 'normal', ['high', 'critical'], 'critical'],
  ['the closest before it of those allowed', 'critical', ['high', 'normal'], 'normal'],
  ['none when none is allowed', 'high', ['high'], null],
  ['none for one nobody knows', 'gone', undefined, null],
])('#808 AC4: the nearest to a priority is %s', (_, id, among, near) => {
  assert.equal(nearPriority(makeRanked(), id, among), near);
});

test('#808 AC2: a project works with those it chose in the order of the workspace, its own words over the shared ones', () => {
  const choice = makeChoice({ ids: ['critical', 'high'], first: 'critical', notes: { high: 'A client waits' } });
  assert.deepEqual(prioritiesThere(makeRanked(), choice), {
    priorities: [{ id: 'high', name: null, color: 'red', note: 'A client waits' }, makePriority()],
    priority: 'critical',
  });
});

test.each<readonly [string, PriorityChoice | undefined, string[], string]>([
  ['chose nothing works with all of them', undefined, ['high', 'normal', 'low', 'critical'], 'normal'],
  [
    'chose only what is gone works with all of them',
    makeChoice({ ids: ['gone'] }),
    ['high', 'normal', 'low', 'critical'],
    'normal',
  ],
  ['gives a new task what it chose', makeChoice(), ['high', 'low'], 'low'],
  [
    'chose one that is gone for a new task gives the shared one',
    makeChoice({ ids: ['high', 'normal'], first: 'gone' }),
    ['high', 'normal'],
    'normal',
  ],
  ['has neither gives the first of its own', makeChoice({ first: 'gone' }), ['high', 'low'], 'high'],
])('#808 AC3: a project that %s', (_, choice, ids, first) => {
  assert.deepEqual(idsOf(prioritiesThere(makeRanked(), choice)), [ids, first]);
});

test.each([
  ['its own', 'critical', 'critical'],
  ['that of a new one when nobody chose', null, 'low'],
  ['that of a new one when its own is gone', 'gone', 'low'],
])('#808 AC1: a task is shown with %s', (_, stored, shown) => {
  assert.equal(priorityOf(makeRanked(), makeChoice(), stored), shown);
});

test.each([
  ['its own where the project works with it', 'high', 'high'],
  ['the nearest the project works with', 'normal', 'low'],
  ['the one of a new task when nobody knows its own', 'gone', 'low'],
  ['the one of a new task when it had none', null, 'low'],
])('#808 AC4: a task that comes to a project takes %s', (_, had, takes) => {
  assert.equal(fitPriority(makeRanked(), makeChoice(), had), takes);
});

test('#808 AC4: a history calls a priority by its name of that day, or by its word while it has none', () => {
  assert.deepEqual(
    ['critical', 'high', 'gone'].map((id) => priorityWord(makeRanked(), id)),
    ['Critical', 'high', 'gone'],
  );
});

test('#808 AC1: an added one comes last and an edited one stays in its place, its words without spaces around', () => {
  const added = priorityWith(USUAL_PRIORITIES, makePriority({ name: ' Critical ', note: ' ' }), true);
  const edited = priorityWith(added, { id: 'high', name: ' ', color: 'blue', note: ' Soon ' }, false);
  assert.deepEqual([added.priorities.at(-1), added.priority], [makePriority({ note: null }), 'critical']);
  assert.deepEqual(edited.priorities[0], { id: 'high', name: null, color: 'blue', note: 'Soon' });
  assert.deepEqual(idsOf(edited), [['high', 'normal', 'low', 'critical'], 'critical']);
});

test('#808 AC1: the priorities take the order named, one not named after the rest', () => {
  const moved = prioritiesOrdered(makeRanked(), ['critical', 'gone', 'low', 'high']);
  assert.deepEqual(idsOf(moved), [['critical', 'low', 'high', 'normal'], 'normal']);
});

test.each([
  ['the one named', 'low', 'low'],
  ['the nearest when none is named', null, 'low'],
  ['the one named, near or not', 'critical', 'critical'],
])('#808 AC4: without the one a new task gets, the next new task gets %s', (_, to, first) => {
  assert.deepEqual(idsOf(priorityWithout(makeRanked(), 'normal', to)), [['high', 'low', 'critical'], first]);
});

test('#808 AC4: without another one, a new task gets the same as before', () => {
  assert.deepEqual(idsOf(priorityWithout(makeRanked(), 'high', 'critical')), [['normal', 'low', 'critical'], 'normal']);
});

test.each([
  ['did not choose it is the same', 'normal', 'low', makeChoice()],
  ['chose neither is the same', 'normal', 'critical', makeChoice()],
  ['chose both keeps the other', 'high', 'low', makeChoice({ ids: ['low'] })],
  ['chose it takes the other in its place', 'high', 'normal', makeChoice({ ids: ['normal', 'low'] })],
  [
    'gave it to new tasks gives them the other',
    'low',
    'normal',
    makeChoice({ ids: ['high', 'normal'], first: 'normal' }),
  ],
])('#808 AC4: once one is removed, the choice of a project that %s', (_, id, to, choice) => {
  assert.deepEqual(choiceWithout(makeRanked(), makeChoice(), { id, to }), choice);
});

test('#808 AC4: with nothing named, a project keeps the rest of its choice, and one of that alone chooses no more', () => {
  const [work, noted] = [makeRanked(), makeChoice({ notes: { low: 'Any day', high: 'Now' } })];
  assert.deepEqual(choiceWithout(work, noted, { id: 'low', to: null }), {
    ids: ['high'],
    first: 'high',
    notes: { high: 'Now' },
  });
  assert.equal(choiceWithout(work, makeChoice({ ids: ['low'] }), { id: 'low', to: null }), null);
});

test.each<readonly [string, Partial<PriorityChoice>, ReturnType<typeof choiceProblem>]>([
  ['two of the workspace', {}, null],
  ['nothing', { ids: [] }, { field: 'ids', kind: 'none' }],
  ['a note too long', { notes: { high: 'n'.repeat(201) } }, { field: 'note', kind: 'long' }],
])('#808 AC5: a project that chooses %s', (_, over, wrong) => {
  assert.deepEqual(choiceProblem(makeChoice(over)), wrong);
});

test('#808 AC2: a choice is kept in the order of the workspace, with words only for what it chose and only where said', () => {
  const notes = { low: ' Any day ', high: ' ', normal: 'Never' };
  const said = makeChoice({ ids: ['low', 'high', 'low'], notes });
  assert.deepEqual(choiceTrimmed(makeRanked(), said), makeChoice({ notes: { low: 'Any day' } }));
});
