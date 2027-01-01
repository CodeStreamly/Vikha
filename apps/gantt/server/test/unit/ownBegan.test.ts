// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the work of a task kept in Vikha began, by the lines of its history: what each status meant the day it was
 * written, not what it is called or means today, and the day a person said over all of it.
 */
import assert from 'node:assert/strict';
import type { FieldChange, WorkMeaning } from '@vikha/domain';
import { test } from 'vitest';
import { USUAL_KEPT, type RankedWork } from '../../src/domain/keptWork.ts';
import { movedTasks } from '../../src/domain/movedTasks.ts';
import type { OwnTask } from '../../src/domain/ownTasks.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import { sourcedOwn } from '../../src/domain/sourcedOwn.ts';
import type { Beginning } from '../../src/domain/tasks.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeChangeMade, makeMoved, makeOwnTask, makeTold } from '../ownTasks.ts';
import { sources } from '../support.ts';

/** How the work of the task began with these lines in its history, as the plan reads it. */
function beginningOf(
  task: OwnTask,
  history: readonly FieldChange[] = [],
  work: RankedWork = USUAL_KEPT,
): Beginning | undefined {
  return sourcedOwn({ tasks: [makeTold(task, { history })], work })[0]?.beginning;
}

test('a move of the tests is of the status, on 3 Dec 2026, by what each meant', () => {
  assert.deepEqual(makeMoved('todo', 'progress'), {
    ...{ field: 'status', from: 'To Do', to: 'In Progress', fromMeans: 'todo', toMeans: 'progress' },
    ...makeChangeMade(),
  });
});

test('AC2: a task was made as what it first left, and its moves are the lines of its status alone', () => {
  const lines = [
    makeMoved('backlog', 'todo', '2026-12-02T10:00'),
    { field: 'title', from: 'Cart', to: 'Checkout', ...makeChangeMade() } as const,
    makeMoved('todo', 'progress', '2026-12-04T10:00'),
  ];
  assert.deepEqual(beginningOf(makeOwnTask('ACME-1', { state: 'progress' }), lines), {
    ...{ made: '2026-12-01', madeAs: 'backlog', said: null },
    moves: [
      { on: '2026-12-02', from: 'backlog', to: 'todo' },
      { on: '2026-12-04', from: 'todo', to: 'progress' },
    ],
  });
});

test('AC2: a task that never moved was made as what its status means', () => {
  const review: RankedWork = { ...USUAL_KEPT, statuses: [{ id: 's-1', name: 'Asked', means: 'review' }] };
  assert.equal(beginningOf(makeOwnTask('ACME-1', { state: 's-1' }), [], review)?.madeAs, 'review');
  assert.equal(beginningOf(makeOwnTask('ACME-1'))?.madeAs, 'todo');
});

test('AC2: a line of a status that says no meanings tells no move', () => {
  const line = { field: 'status', from: 'To Do', to: 'Done', ...makeChangeMade() } as const;
  assert.deepEqual(beginningOf(makeOwnTask('ACME-1', { state: 'done' }), [line]), {
    ...{ made: '2026-12-01', madeAs: 'done', moves: [], said: null },
  });
});

test('AC2: the day a person said the work began goes with the task to the plan', () => {
  const task = makeOwnTask('ACME-1', { state: 'progress' }, { beganSaid: '2026-10-05' });
  assert.equal(beginningOf(task)?.said, '2026-10-05');
  const plan = buildPlan(
    sources({ tasks: sourcedOwn({ tasks: [makeTold(task)], work: USUAL_KEPT }), known: [makeHarbor()] }),
  );
  assert.deepEqual(
    plan.items.map(({ began }) => began),
    ['2026-10-05'],
  );
});

/** How the work began on a task closed on this day that these moves were made of. */
function closedOn(closed: string, moves: readonly FieldChange[]): Beginning['moves'] | undefined {
  return beginningOf(makeOwnTask('ACME-1', { state: 'done' }, { closed }), moves)?.moves;
}

test('AC3: a task done straight from not begun was done the day it is said to have closed', () => {
  const [done, opened] = [makeMoved('todo', 'done', '2026-12-01T10:00'), makeMoved('done', 'todo', '2026-12-02T10:00')];
  assert.deepEqual(closedOn('2026-10-09', [done]), [{ on: '2026-10-09', from: 'todo', to: 'done' }]);
  assert.deepEqual(closedOn('2026-10-09', [done, opened, makeMoved('todo', 'done')]), [
    { on: '2026-12-01', from: 'todo', to: 'done' },
    { on: '2026-12-02', from: 'done', to: 'todo' },
    { on: '2026-10-09', from: 'todo', to: 'done' },
  ]);
});

test('AC3: a task that was worked on keeps the day of each move, whatever day it is said to have closed', () => {
  const worked = [
    makeMoved('todo', 'progress', '2026-12-01T10:00'),
    makeMoved('progress', 'blocked', '2026-12-02T10:00'),
    makeMoved('blocked', 'done'),
  ];
  assert.deepEqual(
    closedOn('2026-10-09', worked)?.map(({ on }) => on),
    ['2026-12-01', '2026-12-02', '2026-12-03'],
  );
});

/** What a usual status meant, what it means from today, and the day the tasks made in it on 1 Dec then began. */
const MEANT_ANEW: readonly (readonly [string, WorkMeaning, string | null])[] = [
  ['todo', 'progress', '2026-12-03'],
  ['progress', 'todo', '2026-12-01'],
  ['progress', 'blocked', '2026-12-01'],
  ['blocked', 'progress', '2026-12-03'],
  ['todo', 'backlog', null],
  ['progress', 'done', '2026-12-01'],
  ['review', 'canceled', '2026-12-01'],
  ['done', 'progress', '2026-12-03'],
  ['todo', 'done', '2026-12-03'],
  ['todo', 'canceled', null],
];

test.each(MEANT_ANEW)('AC2: tasks standing in %s when it comes to mean %s began %s', (id, means, began) => {
  const statuses = USUAL_KEPT.statuses.map((one) => (one.id === id ? { ...one, means } : one));
  const after = { ...USUAL_KEPT, statuses };
  const task = makeOwnTask('ACME-1', { state: id });
  const { tasks, lines } = movedTasks([task], { before: USUAL_KEPT, after, to: null }, makeChangeMade());
  const told = makeTold(tasks[0] ?? task, { history: lines.map(({ change }) => change) });
  const plan = buildPlan(sources({ tasks: sourcedOwn({ tasks: [told], work: after }), known: [makeHarbor()] }));
  assert.deepEqual(
    plan.items.map((item) => item.began),
    [began],
  );
});
