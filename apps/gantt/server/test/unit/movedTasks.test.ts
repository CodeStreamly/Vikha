// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tasks kept in Vikha as the workspace's statuses and types change: moved, told in their histories, closed (#241). */
import assert from 'node:assert/strict';
import { USUAL_WORK, workWithout, type WorkEntry, type WorkLists, type WorkMeaning } from '@vikha/domain';
import { test } from 'vitest';
import { leftWithout, movedTasks } from '../../src/domain/movedTasks.ts';
import { makeChangeMade, makeOwnTask } from '../ownTasks.ts';
import { statusCalled, typeCalled } from '../work.ts';

/** The usual lists without this entry, found by its id. */
function without(list: WorkEntry['list'], id: string): WorkLists {
  return list === 'statuses'
    ? workWithout(USUAL_WORK, { list, entry: statusCalled(USUAL_WORK, id) })
    : workWithout(USUAL_WORK, { list, entry: typeCalled(USUAL_WORK, id) });
}

/** The usual lists with the type «Research», whose tasks go through these statuses. */
function withResearch(statuses: string[] | null): WorkLists {
  return { ...USUAL_WORK, types: [...USUAL_WORK.types, { id: 'own-type', name: 'Research', level: 'task', statuses }] };
}

test('#241 AC4: a removed status hands its tasks over, each with a line that keeps the old name', () => {
  const tasks = [makeOwnTask('ACME-1', { state: 'review' }), makeOwnTask('ACME-2')];
  const named = USUAL_WORK.statuses.map((one) => (one.id === 'review' ? { ...one, name: 'Checking' } : one));
  const lists = { before: { ...USUAL_WORK, statuses: named }, after: without('statuses', 'review'), to: 'progress' };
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
  const lists = { before: USUAL_WORK, after: without('statuses', 'review'), to: 'done' };
  const { tasks } = movedTasks([makeOwnTask('ACME-1', { state: 'review' })], lists, makeChangeMade());
  assert.equal(tasks[0]?.closed, '2026-12-03');
});

test('#241 AC4: a removed type hands its tasks over in the status they are in', () => {
  const lists = { before: USUAL_WORK, after: without('types', 'bug'), to: 'story' };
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

test.each<[WorkMeaning, WorkMeaning, string | null, string | null]>([
  ['review', 'done', null, '2026-12-03'],
  ['done', 'review', '2026-11-30', null],
])('a status that meant %s and means %s now closes or opens its tasks with no line', (was, now, closed, then) => {
  const status = USUAL_WORK.statuses.find(({ means }) => means === was);
  assert.ok(status !== undefined);
  const statuses = USUAL_WORK.statuses.map((one) => (one.id === status.id ? { ...one, means: now } : one));
  const lists = { before: USUAL_WORK, after: { ...USUAL_WORK, statuses }, to: null };
  const { tasks, lines } = movedTasks(
    [makeOwnTask('ACME-1', { state: status.id }, { closed })],
    lists,
    makeChangeMade(),
  );
  assert.deepEqual([tasks.map((task) => task.closed), lines], [[then], []]);
});

test('a status that means work going on now fixes the estimates of its tasks with no line', () => {
  const statuses = USUAL_WORK.statuses.map((one) => (one.id === 'todo' ? { ...one, means: 'progress' as const } : one));
  const lists = { before: USUAL_WORK, after: { ...USUAL_WORK, statuses }, to: null };
  const sub = makeOwnTask('ACME-2', { kind: 'subtask', parent: 'ACME-1', estimate: 8 });
  const { tasks, lines } = movedTasks([sub], lists, makeChangeMade());
  assert.deepEqual([tasks[0]?.estimateAt, tasks[0]?.draft.remaining, lines], ['2026-12-03', 8, []]);
});

test('#241 AC4: a task whose type goes with nowhere named is refused, and one no status fits stays in its own', () => {
  const task = makeOwnTask('ACME-1', { kind: 'bug', state: 'review' });
  const gone = { before: USUAL_WORK, after: without('types', 'bug'), to: null };
  assert.throws(() => movedTasks([task], gone, makeChangeMade()), { field: 'kind', kind: 'gone' });
  const before = withResearch(['nothing']);
  const after = { ...before, types: before.types.filter(({ id }) => id !== 'bug') };
  const { tasks } = movedTasks([task], { before, after, to: 'own-type' }, makeChangeMade());
  assert.equal(tasks[0]?.draft.state, 'review');
});

test('a rename moves nothing', () => {
  const statuses = USUAL_WORK.statuses.map((one) => ({ ...one, name: `${one.id} now` }));
  const lists = { before: USUAL_WORK, after: { ...USUAL_WORK, statuses }, to: null };
  assert.deepEqual(movedTasks([makeOwnTask('ACME-1')], lists, makeChangeMade()), { tasks: [], lines: [] });
});

test('#241 AC4: the tasks left without a place are those of a status or a type that is no more', () => {
  const tasks = [
    makeOwnTask('ACME-1', { kind: 'bug' }),
    makeOwnTask('ACME-2', { state: 'review' }),
    makeOwnTask('ACME-3'),
  ];
  const left = [without('types', 'bug'), without('statuses', 'review'), USUAL_WORK].map((lists) =>
    leftWithout(tasks, lists).map(({ key }) => key),
  );
  assert.deepEqual(left, [['ACME-1'], ['ACME-2'], []]);
});

/** The usual lists before and after this status comes to mean something else, called so by the workspace or by nobody. */
function meaning(id: string, means: WorkMeaning, name: string | null = 'Held'): Parameters<typeof movedTasks>[1] {
  const [before, after] = [statusCalled(USUAL_WORK, id).means, means].map((said) => ({
    ...USUAL_WORK,
    statuses: USUAL_WORK.statuses.map((one) => (one.id === id ? { ...one, name, means: said } : one)),
  }));
  assert.ok(before !== undefined && after !== undefined);
  return { before, after, to: null };
}

test('what blocked a task is told in its history when its status comes to mean something else', () => {
  const made = makeChangeMade({ comment: 'we wait no more' });
  const tasks = [
    makeOwnTask('ACME-1', { state: 'blocked', blockedNote: 'The bank' }),
    makeOwnTask('ACME-2', { state: 'blocked' }),
  ];
  const { tasks: kept, lines } = movedTasks(tasks, meaning('blocked', 'progress'), made);
  assert.deepEqual(
    kept.map(({ key, draft }) => [key, draft.blockedNote]),
    [['ACME-1', null]],
  );
  assert.deepEqual(lines, [{ key: 'ACME-1', change: { field: 'blockedNote', from: 'The bank', to: null, ...made } }]);
});

test('a status that comes to mean blocked leaves the day of it on its tasks alone', () => {
  const tasks = [makeOwnTask('ACME-1', { state: 'review' }), makeOwnTask('ACME-2')];
  const { tasks: kept, lines } = movedTasks(tasks, meaning('review', 'blocked'), makeChangeMade());
  assert.deepEqual(
    kept.map(({ key }) => key),
    ['ACME-1'],
  );
  const means = { fromMeans: 'review', toMeans: 'blocked' };
  assert.deepEqual(lines, [
    { key: 'ACME-1', change: { field: 'status', from: 'Held', to: 'Held', ...means, ...makeChangeMade() } },
  ]);
});

test('#241 AC4: a sub-task handed to a status where work goes on is told of its hours left too', () => {
  const sub = makeOwnTask('ACME-2', { kind: 'subtask', parent: 'ACME-1', estimate: 8 });
  const lists = { before: USUAL_WORK, after: without('statuses', 'todo'), to: 'progress' };
  const { lines } = movedTasks([sub], lists, makeChangeMade());
  assert.deepEqual(
    lines.map(({ change: { field, from, to } }) => [field, from, to]),
    [
      ['status', 'To Do', 'In Progress'],
      ['remaining', null, 8],
    ],
  );
});
