// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The true days of a task's work said by a person: kept with a line each, given back to Vikha's count by null, and
 * refused by the field and its kind when they cannot be.
 */
import assert from 'node:assert/strict';
import type { TaskChange, TaskChanging, WorkDays } from '@vikha/domain';
import { test } from 'vitest';
import type { OwnTask, TasksWritten } from '../../src/domain/ownTasks.ts';
import { changedTask } from '../../src/domain/savingTasks.ts';
import { TaskMovedOnError } from '../../src/domain/taskRefusals.ts';
import { makeChangeMade, makeHeldTasks, makeMoved, makeOwnTask, makeTaskChanging, makeTaskSaver } from '../ownTasks.ts';

/** A task with what was done to it. */
type Told = readonly [task: OwnTask, history: readonly TaskChange[]];

/** A task taken on 2 Dec 2026 and finished today, the 3rd, as Vikha counts it. */
const makeFinished = (over: Partial<OwnTask> = {}, more: readonly TaskChange[] = []): Told => [
  makeOwnTask('ACME-1', { state: 'done' }, { closed: '2026-12-03', ...over }),
  [makeMoved('todo', 'progress', '2026-12-02T10:00'), makeMoved('progress', 'done'), ...more],
];

/** A task to be done, with nothing done to it. */
const makeUntouched = (over: Partial<OwnTask> = {}): Told => [makeOwnTask('ACME-1', {}, over), []];

/** The line of a day of the work changed by pm-1 now. */
function makeDayLine(field: keyof WorkDays, from: string | null, to: string | null): TaskChange {
  return { field, from, to, ...makeChangeMade() };
}

/** What a save of the task keeps, these fields asked of it. */
function saved([task, history]: Told, asked: TaskChanging['task'], was: TaskChanging['was'] = {}): TasksWritten {
  const held = { ...makeHeldTasks([task]), historyOf: () => history };
  return changedTask(held, { ...makeTaskChanging(was, asked), key: task.key }, makeTaskSaver());
}

/** The two days the task is kept with, the first as said, and the lines its history gets. */
function keptOf({ tasks, lines }: TasksWritten): unknown {
  return [tasks.map(({ beganSaid, closed }) => [beganSaid, closed]), lines.map(({ change }) => change)];
}

test('AC3: both days said of a finished task are kept, each a line from the day Vikha counted', () => {
  const asked = { began: '2026-10-05', closed: '2026-10-09' };
  assert.deepEqual(keptOf(saved(makeFinished(), asked, { began: '2026-12-02', closed: '2026-12-03' })), [
    [['2026-10-05', '2026-10-09']],
    [makeDayLine('began', '2026-12-02', '2026-10-05'), makeDayLine('closed', '2026-12-03', '2026-10-09')],
  ]);
});

test('AC3: null gives each day back to what Vikha counts, whatever was said between', () => {
  const said = [
    makeDayLine('closed', '2026-12-03', '2026-10-09'),
    makeDayLine('began', '2026-12-02', '2026-10-05'),
    makeDayLine('closed', '2026-10-09', '2026-10-12'),
  ];
  const task = makeFinished({ beganSaid: '2026-10-05', closed: '2026-10-12' }, said);
  assert.deepEqual(keptOf(saved(task, { began: null, closed: null })), [
    [[null, '2026-12-03']],
    [makeDayLine('began', '2026-10-05', '2026-12-02'), makeDayLine('closed', '2026-10-12', '2026-12-03')],
  ]);
});

test('AC3: the day a task closed is said as it is closed, and given back is the day of that save', () => {
  const [task] = makeUntouched({ beganSaid: '2026-10-05' });
  const written = saved([task, []], { state: 'done', closed: '2026-10-09' });
  const lines = [makeMoved('todo', 'done'), makeDayLine('closed', null, '2026-10-09')];
  assert.deepEqual(keptOf(written), [[['2026-10-05', '2026-10-09']], lines]);
  const [closed = task] = written.tasks;
  assert.deepEqual(keptOf(saved([closed, lines], { closed: null })), [
    [['2026-10-05', '2026-12-03']],
    [makeDayLine('closed', '2026-10-09', '2026-12-03')],
  ]);
});

test('AC3: what was said of an earlier closing says nothing of a later one', () => {
  const [task, history] = makeFinished({ closed: '2026-10-20' }, [
    makeDayLine('closed', '2026-12-03', '2026-10-09'),
    makeMoved('done', 'progress'),
    makeMoved('progress', 'canceled'),
    makeDayLine('closed', '2026-12-02', '2026-10-20'),
  ]);
  assert.deepEqual(keptOf(saved([task, history], { closed: null })), [
    [[null, '2026-12-02']],
    [makeDayLine('closed', '2026-10-20', '2026-12-02')],
  ]);
});

test('AC3: a day given back is the one counted till it was said, though the finished task was cancelled since', () => {
  const { draft } = makeOwnTask('ACME-1', { state: 'canceled' });
  const more = [makeDayLine('closed', '2026-12-02', '2026-10-09'), makeMoved('done', 'canceled')];
  assert.deepEqual(keptOf(saved(makeFinished({ draft, closed: '2026-10-09' }, more), { closed: null })), [
    [[null, '2026-12-02']],
    [makeDayLine('closed', '2026-10-09', '2026-12-02')],
  ]);
});

test('AC3: a task opened again loses the day said of its closing and keeps that of its beginning', () => {
  const written = saved(makeFinished({ beganSaid: '2026-10-05', closed: '2026-10-09' }), { state: 'progress' });
  assert.deepEqual(keptOf(written), [[['2026-10-05', null]], [makeMoved('done', 'progress')]]);
});

test('AC3: a task open again has no day it closed, whatever was said of an earlier closing', () => {
  const said = makeDayLine('closed', '2026-12-03', '2026-10-09');
  const opened = makeFinished({ closed: null, draft: makeOwnTask('ACME-1', { state: 'progress' }).draft }, [said]);
  const moved: Told = [opened[0], [...opened[1], makeMoved('done', 'progress')]];
  const asked = { title: 'Pay', closed: null };
  assert.deepEqual(
    [opened, moved].map((task) => saved(task, asked).tasks.map(({ closed }) => closed)),
    [[null], [null]],
  );
});

test('AC3: a day said of an earlier closing is not taken for the count of one its status came to mean later', () => {
  const [task, history] = makeFinished({ closed: '2026-12-02' }, [
    makeDayLine('closed', '2026-12-01', '2026-10-09'),
    makeMoved('done', 'progress'),
  ]);
  assert.deepEqual(saved([task, history], { closed: null }).tasks, []);
  const reopened = [makeDayLine('closed', '2026-12-01', '2026-10-09'), makeMoved('progress', 'done')];
  assert.deepEqual(saved(makeFinished({ closed: '2026-12-02' }, reopened), { closed: null }).tasks, []);
});

test('AC3: a day said of a task made finished, or put back to be done, is kept', () => {
  const made: Told = [makeOwnTask('ACME-1', { state: 'done' }, { closed: '2026-12-03' }), []];
  assert.deepEqual(keptOf(saved(made, { began: '2026-10-05' })), [
    [['2026-10-05', '2026-12-03']],
    [makeDayLine('began', null, '2026-10-05')],
  ]);
  const back: Told = [makeOwnTask('ACME-1'), [makeMoved('todo', 'progress'), makeMoved('progress', 'todo')]];
  assert.deepEqual(keptOf(saved(back, { began: '2026-10-05' })), [
    [['2026-10-05', null]],
    [makeDayLine('began', '2026-12-03', '2026-10-05')],
  ]);
});

test('AC3: a day said as the task goes back to be done is held against what this very change says of it', () => {
  const made: Told = [makeOwnTask('ACME-1', { state: 'review' }), []];
  assert.deepEqual(keptOf(saved(made, { state: 'todo', began: '2026-10-05' })), [
    [['2026-10-05', null]],
    [makeMoved('review', 'todo'), makeDayLine('began', '2026-12-01', '2026-10-05')],
  ]);
});

/** What is asked of which task, and the field and the kind it is refused by with its words. */
const REFUSED: readonly (readonly [string, Told, TaskChanging['task'], string, string, RegExp])[] = [
  ['the closing of an open task', makeUntouched(), { closed: '2026-12-01' }, 'closed', 'open', /finish or cancel it/u],
  ['a closing as it is opened', makeFinished(), { state: 'todo', closed: '2026-12-01' }, 'closed', 'open', /finish/u],
  ['a beginning not begun', makeUntouched(), { began: '2026-12-01' }, 'began', 'notBegun', /status of work/u],
  ['a beginning to come', makeFinished(), { began: '2026-12-04' }, 'began', 'future', /today or an earlier day/u],
  ['a closing to come', makeFinished(), { closed: '2026-12-04' }, 'closed', 'future', /today or an earlier day/u],
  [
    'a closing before the beginning said',
    makeFinished({ beganSaid: '2026-12-02' }),
    { closed: '2026-12-01' },
    ...(['closed', 'beforeBegan', /earlier day it began/u] as const),
  ],
  [
    'a beginning after the closing',
    makeFinished({ closed: '2026-10-09' }),
    { began: '2026-10-10' },
    ...(['began', 'afterClosed', /later day it closed/u] as const),
  ],
  [
    'the two the other way round',
    makeFinished(),
    { began: '2026-10-09', closed: '2026-10-08' },
    ...(['began', 'afterClosed', /later day it closed/u] as const),
  ],
];

test.each(REFUSED)('AC3: %s is refused in words that name what to do', (_name, task, asked, field, kind, message) => {
  assert.throws(() => saved(task, asked), { field, kind, message });
});

test('AC3: a closing said before the beginning Vikha counted is kept, the work begun by that day', () => {
  const task = makeFinished();
  assert.deepEqual(keptOf(saved(task, { closed: '2026-12-01' })), [
    [[null, '2026-12-01']],
    [makeDayLine('closed', '2026-12-03', '2026-12-01')],
  ]);
});

test('AC3: a beginning given back to the count is told as the day the work closed, where the count is later', () => {
  const task = makeFinished({ beganSaid: '2026-10-05', closed: '2026-10-09' });
  assert.deepEqual(keptOf(saved(task, { began: null })), [
    [[null, '2026-10-09']],
    [makeDayLine('began', '2026-10-05', '2026-10-09')],
  ]);
});

test('AC3: today is no day to come, and work may close the day it began', () => {
  const today = { began: '2026-12-03', closed: '2026-12-03' };
  assert.deepEqual(keptOf(saved(makeFinished(), today)), [
    [['2026-12-03', '2026-12-03']],
    [makeDayLine('began', '2026-12-02', '2026-12-03')],
  ]);
});

test('AC3: a day somebody changed since it was read is refused, and one already as asked is no conflict', () => {
  const task = makeFinished({ beganSaid: '2026-10-05' });
  assert.throws(() => saved(task, { began: '2026-10-07' }, { began: '2026-12-02' }), new TaskMovedOnError('ACME-1'));
  assert.throws(() => saved(task, { closed: '2026-10-09' }, { closed: null }), new TaskMovedOnError('ACME-1'));
  assert.deepEqual(saved(task, { began: '2026-10-05' }, { began: '2026-12-02' }).lines, []);
  assert.deepEqual(
    saved(makeFinished(), { began: null, closed: null }, { began: '2026-10-05', closed: null }).tasks,
    [],
  );
});

test('AC3: a day that is the one Vikha counts changes nothing', () => {
  assert.deepEqual(saved(makeFinished(), { began: '2026-12-02', closed: '2026-12-03' }).lines, []);
});
