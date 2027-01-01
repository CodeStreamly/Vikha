// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tasks kept in Vikha as the workspace's statuses and types change: moved, told in their histories, closed (#241). */
import assert from 'node:assert/strict';
import { workWithout, type WorkEntry, type WorkMeaning } from '@vikha/domain';
import { test } from 'vitest';
import { USUAL_KEPT, type RankedWork } from '../../src/domain/keptWork.ts';
import { movedTasks } from '../../src/domain/movedTasks.ts';
import { TasksLeftError } from '../../src/domain/taskRefusals.ts';
import { makeChangeMade, makeMoved, makeOwnTask } from '../ownTasks.ts';
import { statusCalled, typeCalled } from '../work.ts';

/** The usual lists without this entry, found by its id. */
function without(list: WorkEntry['list'], id: string): RankedWork {
  const left =
    list === 'statuses'
      ? workWithout(USUAL_KEPT, { list, entry: statusCalled(USUAL_KEPT, id) })
      : workWithout(USUAL_KEPT, { list, entry: typeCalled(USUAL_KEPT, id) });
  return { ...USUAL_KEPT, ...left };
}

/** The usual lists with the type «Research», whose tasks go through these statuses. */
function withResearch(statuses: string[] | null): RankedWork {
  return { ...USUAL_KEPT, types: [...USUAL_KEPT.types, { id: 'own-type', name: 'Research', level: 'task', statuses }] };
}

test('#241 AC4: a removed status hands its tasks over, each with a line that keeps the old name', () => {
  const tasks = [makeOwnTask('ACME-1', { state: 'review' }), makeOwnTask('ACME-2')];
  const named = USUAL_KEPT.statuses.map((one) => (one.id === 'review' ? { ...one, name: 'Checking' } : one));
  const lists = { before: { ...USUAL_KEPT, statuses: named }, after: without('statuses', 'review'), to: 'progress' };
  const { tasks: moved, lines } = movedTasks(tasks, lists, makeChangeMade({ comment: 'merged', agent: 'Agent' }));
  assert.deepEqual(
    moved.map(({ key, draft }) => [key, draft.state]),
    [['ACME-1', 'progress']],
  );
  const means = { fromMeans: 'review', toMeans: 'progress' };
  const change = { field: 'status', from: 'Checking', to: 'In Progress', ...means };
  assert.deepEqual(lines, [
    { key: 'ACME-1', change: { ...change, ...makeChangeMade({ comment: 'merged', agent: 'Agent' }) } },
  ]);
});

test('#241 AC4: tasks handed to a status that means done are closed that day', () => {
  const lists = { before: USUAL_KEPT, after: without('statuses', 'review'), to: 'done' };
  const { tasks } = movedTasks([makeOwnTask('ACME-1', { state: 'review' })], lists, makeChangeMade());
  assert.equal(tasks[0]?.closed, '2026-12-03');
});

test('#241 AC4: a removed type hands its tasks over in the status they are in', () => {
  const lists = { before: USUAL_KEPT, after: without('types', 'bug'), to: 'story' };
  const { tasks, lines } = movedTasks(
    [makeOwnTask('ACME-1', { kind: 'bug', state: 'review' })],
    lists,
    makeChangeMade(),
  );
  assert.deepEqual([tasks[0]?.draft.kind, tasks[0]?.draft.state], ['story', 'review']);
  assert.deepEqual(
    lines.map(({ change }) => [change.field, change.from, change.to]),
    [['type', 'bug', 'story']],
  );
});

test.each<[string, string[], string]>([
  ['review', ['todo', 'review', 'done'], 'review'],
  ['review', ['todo', 'progress', 'done'], 'progress'],
  ['progress', ['todo', 'review', 'done'], 'review'],
  ['blocked', ['todo', 'progress', 'done'], 'progress'],
  ['canceled', ['todo', 'done'], 'done'],
  ['done', ['todo', 'canceled'], 'todo'],
])('#241 AC4: a task in %s given a type that goes through %j stands in %s', (state, statuses, stands) => {
  const before = withResearch(statuses);
  const after = { ...before, types: before.types.filter(({ id }) => id !== 'bug') };
  const lists = { before, after, to: 'own-type' };
  const { tasks } = movedTasks([makeOwnTask('ACME-1', { kind: 'bug', state })], lists, makeChangeMade());
  assert.equal(tasks[0]?.draft.state, stands);
});

/** The usual lists before and after this status, called «Held» by the workspace, comes to mean something else. */
function meaning(id: string, means: WorkMeaning): Parameters<typeof movedTasks>[1] {
  const [before, after] = [statusCalled(USUAL_KEPT, id).means, means].map((said) => ({
    ...USUAL_KEPT,
    statuses: USUAL_KEPT.statuses.map((one) => (one.id === id ? { ...one, name: 'Held', means: said } : one)),
  }));
  assert.ok(before !== undefined && after !== undefined);
  return { before, after, to: null };
}

/** The line of a task in «Held», whose status meant this and means that now. */
function makeHeldLine(was: WorkMeaning, now: WorkMeaning): ReturnType<typeof movedTasks>['lines'][number] {
  return { key: 'ACME-1', change: { ...makeMoved(was, now), from: 'Held', to: 'Held' } };
}

test.each<[WorkMeaning, WorkMeaning, string | null, string | null]>([
  ['review', 'done', null, '2026-12-03'],
  ['done', 'review', '2026-11-30', null],
])('a status that meant %s and means %s now closes or opens its tasks, each with a line', (was, now, closed, then) => {
  const task = makeOwnTask('ACME-1', { state: was }, { closed });
  const { tasks, lines } = movedTasks([task], meaning(was, now), makeChangeMade());
  assert.deepEqual([tasks.map((one) => one.closed), lines], [[then], [makeHeldLine(was, now)]]);
});

test.each<[WorkMeaning, WorkMeaning]>([
  ['progress', 'review'],
  ['done', 'canceled'],
  ['todo', 'backlog'],
  ['blocked', 'todo'],
])('a status that meant %s and means %s now leaves its tasks as they were, with no line', (was, now) => {
  const task = makeOwnTask('ACME-1', { state: was }, { closed: was === 'done' ? '2026-11-30' : null });
  assert.deepEqual(movedTasks([task], meaning(was, now), makeChangeMade()), { tasks: [], lines: [] });
});

test('a status that means work going on now fixes the estimates of its tasks, whose one line is the day it began', () => {
  const statuses = USUAL_KEPT.statuses.map((one) => (one.id === 'todo' ? { ...one, means: 'progress' as const } : one));
  const lists = { before: USUAL_KEPT, after: { ...USUAL_KEPT, statuses }, to: null };
  const sub = makeOwnTask('ACME-2', { kind: 'subtask', parent: 'ACME-1', estimate: 8 });
  const { tasks, lines } = movedTasks([sub], lists, makeChangeMade());
  assert.deepEqual([tasks[0]?.estimateAt, tasks[0]?.draft.remaining], ['2026-12-03', null]);
  assert.deepEqual(lines, [{ key: 'ACME-2', change: makeMoved('todo', 'progress') }]);
});

test('#241 AC4: a task whose type goes with nowhere named is refused, and one no status fits stays in its own', () => {
  const task = makeOwnTask('ACME-1', { kind: 'bug', state: 'review' });
  const gone = { before: USUAL_KEPT, after: without('types', 'bug'), to: null };
  assert.throws(() => movedTasks([task], gone, makeChangeMade()), new TasksLeftError(1));
  const before = withResearch(['nothing']);
  const after = { ...before, types: before.types.filter(({ id }) => id !== 'bug') };
  const { tasks } = movedTasks([task], { before, after, to: 'own-type' }, makeChangeMade());
  assert.equal(tasks[0]?.draft.state, 'review');
});

test('a rename moves nothing', () => {
  const statuses = USUAL_KEPT.statuses.map((one) => ({ ...one, name: `${one.id} now` }));
  const lists = { before: USUAL_KEPT, after: { ...USUAL_KEPT, statuses }, to: null };
  assert.deepEqual(movedTasks([makeOwnTask('ACME-1')], lists, makeChangeMade()), { tasks: [], lines: [] });
});

test('#241 AC4: the tasks left without a place are those of a status or a type that is no more', () => {
  const tasks = [
    makeOwnTask('ACME-1', { kind: 'bug' }),
    makeOwnTask('ACME-2', { state: 'review' }),
    makeOwnTask('ACME-3'),
  ];
  const gone = [
    { after: without('types', 'bug'), to: 'task' },
    { after: without('statuses', 'review'), to: 'progress' },
    { after: USUAL_KEPT, to: null },
  ];
  const left = gone.map((lists) =>
    movedTasks(tasks, { before: USUAL_KEPT, ...lists }, makeChangeMade()).tasks.map(({ key }) => key),
  );
  assert.deepEqual(left, [['ACME-1'], ['ACME-2'], []]);
});

test('what blocked a task is told in its history when its status comes to mean something else', () => {
  const made = makeChangeMade({ comment: 'we wait no more' });
  const tasks = [
    makeOwnTask('ACME-1', { state: 'blocked', blockedNote: 'The bank' }),
    makeOwnTask('ACME-2', { state: 'blocked' }),
  ];
  const { tasks: kept, lines } = movedTasks(tasks, meaning('blocked', 'progress'), made);
  assert.deepEqual(
    kept.map(({ key, draft }) => [key, draft.blockedNote]),
    [
      ['ACME-1', null],
      ['ACME-2', null],
    ],
  );
  const status = { ...makeMoved('blocked', 'progress'), from: 'Held', to: 'Held', ...made };
  assert.deepEqual(lines, [
    { key: 'ACME-1', change: { field: 'blockedNote', from: 'The bank', to: null, ...made } },
    { key: 'ACME-1', change: status },
    { key: 'ACME-2', change: status },
  ]);
});

test.each<WorkMeaning>(['review', 'todo'])(
  'a status that meant %s and comes to mean blocked leaves the day of it on its tasks alone',
  (was) => {
    const tasks = [makeOwnTask('ACME-1', { state: was }), makeOwnTask('ACME-2', { state: 'progress' })];
    const { tasks: kept, lines } = movedTasks(tasks, meaning(was, 'blocked'), makeChangeMade());
    assert.deepEqual(
      kept.map(({ key }) => key),
      ['ACME-1'],
    );
    assert.deepEqual(lines, [makeHeldLine(was, 'blocked')]);
  },
);

test('#241 AC4: a sub-task handed to a status where work goes on is told of it alone, not of hours nobody said', () => {
  const sub = makeOwnTask('ACME-2', { kind: 'subtask', parent: 'ACME-1', estimate: 8 });
  const lists = { before: USUAL_KEPT, after: without('statuses', 'todo'), to: 'progress' };
  const { lines } = movedTasks([sub], lists, makeChangeMade());
  assert.deepEqual(
    lines.map(({ change: { field, from, to } }) => [field, from, to]),
    [['status', 'To Do', 'In Progress']],
  );
});
