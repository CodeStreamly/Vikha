// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the tasks of an entry that goes get: each its own answer or the one for all, over exactly the tasks the person was
 * shown, by keys or by the mark of an agent's reading (#821).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  AnswersLackingError,
  isShown,
  refuseLacking,
  shownOf,
  tasksAnswered,
  tasksMark,
  type Answering,
} from '../../src/domain/answeredTasks.ts';
import { ListChangedError } from '../../src/domain/conflict.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { makeOwnTask } from '../ownTasks.ts';

/** Three tasks that have what goes, the second called otherwise once. */
const HAVING = [
  makeOwnTask('ACME-1'),
  makeOwnTask('ACME-2', {}, { formerKeys: ['OLD-7', 'ACME-2'] }),
  makeOwnTask('ACME-3'),
];

/** Their keys. */
const KEYS = HAVING.map(({ key }) => key);

/** What it is refused with while this many wait for an answer. */
const waiting = (left: number): Error => new RefusedError(String(left));

/** Each task with the key it was shown under and what it gets. */
function told(asked: Answering): unknown[] {
  return tasksAnswered(HAVING, asked, waiting).map(({ task, shown, to, state }) => [task.key, shown, to, state]);
}

/** What each task gets. */
const gets = (asked: Answering): string[] => tasksAnswered(HAVING, asked, waiting).map(({ to }) => to);

test('#821 AC2: a task gets its own answer, any other the one for all', () => {
  const each = { 'ACME-3': { to: 'done', state: 'review' } };
  assert.deepEqual(told({ to: 'low', each, seen: KEYS }), [
    ['ACME-1', 'ACME-1', 'low', undefined],
    ['ACME-2', 'ACME-2', 'low', undefined],
    ['ACME-3', 'ACME-3', 'done', 'review'],
  ]);
});

test('#821 AC2: a key is today’s or one the task had before, and the answer names it as it was shown', () => {
  const seen = ['ACME-3', 'OLD-7', 'ACME-1'];
  assert.deepEqual(told({ to: 'low', each: { 'OLD-7': { to: 'high' } }, seen }), [
    ['ACME-1', 'ACME-1', 'low', undefined],
    ['ACME-2', 'OLD-7', 'high', undefined],
    ['ACME-3', 'ACME-3', 'low', undefined],
  ]);
});

test('#821: with nothing shown every task gets the one for all, as before', () => {
  assert.deepEqual([isShown({ to: 'low' }), isShown({ to: 'low', seen: [] })], [false, true]);
  assert.deepEqual(gets({ to: 'low' }), ['low', 'low', 'low']);
});

test('#821 AC4: tasks nobody said an answer for hold the removal back, as many as they are', () => {
  const each = { 'ACME-1': { to: 'high' } };
  assert.throws(() => gets({ to: null, each, seen: KEYS }), waiting(2));
  assert.throws(() => gets({ to: null }), waiting(3));
  const every = Object.fromEntries(KEYS.map((key) => [key, { to: 'high' }]));
  assert.deepEqual(gets({ to: null, each: every, seen: KEYS }), ['high', 'high', 'high']);
});

test.each([
  ['one more has it', { seen: ['ACME-1', 'ACME-2'] }],
  ['one has it no more', { seen: [...KEYS, 'ACME-4'] }],
  ['another one has it', { seen: ['ACME-1', 'ACME-2', 'ACME-4'] }],
  ['one stands there under both its keys', { seen: ['ACME-1', 'ACME-2', 'OLD-7'] }],
  ['the mark is of another reading', { mark: tasksMark(HAVING.slice(1)) }],
  [
    'the mark is of as many tasks, one of them another',
    { mark: tasksMark([...HAVING.slice(1), makeOwnTask('ACME-4')]) },
  ],
])('#821 AC6: it is refused as changed when %s', (_, shown) => {
  assert.throws(() => gets({ to: 'low', ...shown }), ListChangedError);
});

test('#821 AC6: the mark of a reading stands for its keys, in whatever order they were read', () => {
  const mark = tasksMark(HAVING.toReversed());
  assert.deepEqual(gets({ to: 'low', each: { 'ACME-2': { to: 'high' } }, mark }), ['low', 'high', 'low']);
  assert.deepEqual([tasksMark([]) === mark, tasksMark(HAVING) === mark], [false, true]);
});

test('#821 AC6: a mark given before the server started anew still stands for the same tasks', () => {
  assert.deepEqual(gets({ to: 'low', mark: '3-4e8d62d2e8798820' }), ['low', 'low', 'low']);
});

test('#821: a change of the lists carries on what was said of the tasks, and no word of what was not', () => {
  const said = [{}, { each: { 'ACME-1': { to: 'high' } } }, { seen: KEYS }, { mark: tasksMark(HAVING) }];
  assert.deepEqual(
    said.map((shown) => shownOf({ to: 'low', ...shown })),
    said,
  );
});

test('#821 AC2: an agent’s answer for a task that does not have it is refused with its key', () => {
  const asked = { to: 'low', each: { 'ACME-9': { to: 'high' } }, mark: tasksMark(HAVING) };
  assert.throws(() => gets(asked), {
    name: new RefusedError('').name,
    message: 'ACME-9 does not have it: say an answer only for the tasks that do',
  });
});

test('#821 AC4: the answers a project does not work with are refused together, by the keys the tasks were shown under', () => {
  const answered = tasksAnswered(HAVING, { to: 'low', seen: ['ACME-1', 'OLD-7', 'ACME-3'] }, waiting);
  assert.doesNotThrow(() => {
    refuseLacking(answered, () => true);
  });
  assert.throws(
    () => {
      refuseLacking(answered, ({ task }) => task.key === 'ACME-1');
    },
    (error: unknown) => {
      assert.ok(error instanceof AnswersLackingError);
      const message = 'What these tasks would get is not there for them: OLD-7, ACME-3';
      assert.deepEqual([error.kind, error.keys, error.message], ['lacks', ['OLD-7', 'ACME-3'], message]);
      return true;
    },
  );
});
