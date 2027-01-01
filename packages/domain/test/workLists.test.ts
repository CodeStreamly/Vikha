// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses, types and priorities every package's tests start from: their defaults written out, an override that changes only
 * its field, and an entry found by its id or its name.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  entryCalled,
  makeChoice,
  makeLumenWork,
  makePriority,
  makeRanked,
  makeWorkStatus,
  makeWorkType,
} from './workLists.ts';

test('a status is «Testing», in review, and a type «Research», a task through every status', () => {
  const [status, type] = [makeWorkStatus(), makeWorkType()];
  assert.deepEqual(
    [status, type, makeWorkStatus({ id: 'x' }), makeWorkType({ level: 'sub' })],
    [
      { id: 'own-status', name: 'Testing', means: 'review' },
      { id: 'own-type', name: 'Research', level: 'task', statuses: null },
      { ...status, id: 'x' },
      { ...type, level: 'sub' },
    ],
  );
});

test('a priority is the red «Critical», put after the three starting ones, and a project chose the first and the last', () => {
  assert.deepEqual(
    [makePriority(), makePriority({ note: null }), makeChoice(), makeChoice({ first: 'high' })],
    [
      { id: 'critical', name: 'Critical', color: 'red', note: 'The shop cannot sell' },
      { ...makePriority(), note: null },
      { ids: ['high', 'low'], first: 'low', notes: {} },
      { ids: ['high', 'low'], first: 'high', notes: {} },
    ],
  );
  const [one, other] = [makeRanked(), makeRanked(makePriority({ id: 'x' }), makePriority({ id: 'y' }))];
  assert.deepEqual(
    [one, other].map(({ priorities, priority }) => [priorities.map(({ id }) => id), priority]),
    [
      [['high', 'normal', 'low', 'critical'], 'normal'],
      [['high', 'normal', 'low', 'x', 'y'], 'normal'],
    ],
  );
});

test('Lumen Works kept none of the starting statuses, and one type of its own among the tasks', () => {
  const { statuses, types } = makeLumenWork();
  assert.deepEqual(
    [statuses.map(({ id, means }) => [id, means]), types.map(({ id, level, statuses: own }) => [id, level, own])],
    [
      [
        ['ideas', 'backlog'],
        ['cut', 'progress'],
        ['aired', 'done'],
      ],
      [
        ['epic', 'over', null],
        ['shoot', 'task', ['ideas', 'aired']],
        ['subtask', 'sub', null],
      ],
    ],
  );
});

test('an entry is found by its id or its name, and one nobody is called fails by name', () => {
  const lumen = makeLumenWork();
  assert.deepEqual(
    [entryCalled(lumen, 'statuses', 'In the cut'), entryCalled(lumen, 'types', 'shoot')],
    [lumen.statuses[1], lumen.types[1]],
  );
  assert.throws(() => entryCalled(lumen, 'types', 'Trip'), /nothing is called «Trip»/u);
});
