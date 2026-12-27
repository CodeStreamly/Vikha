// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priority and the labels asked of a task kept in Vikha: whose spelling a label takes, what a change of them leaves
 * in the history, and the levels that have neither (#492).
 */
import assert from 'node:assert/strict';
import type { TaskDraft } from '@vikha/domain';
import { test } from 'vitest';
import type { OwnTask, TasksWritten } from '../../src/domain/ownTasks.ts';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import { TaskMovedOnError } from '../../src/domain/taskRefusals.ts';
import {
  makeChangeMade,
  makeHeldTasks,
  makeOwnTask,
  makeTaskAdding,
  makeTaskChanging,
  makeTaskSaver,
} from '../ownTasks.ts';

/** A task with these labels, beside others of «Harbor» with «Launch» and of «Pier» with «Site». */
const labelledOnes = (labels: string[] | null): OwnTask[] => [
  makeOwnTask('ACME-1', { labels }),
  makeOwnTask('ACME-2', { labels: ['Launch'] }),
  makeOwnTask('ACME-3', { project: 'pier', labels: ['Site'] }),
];

/** The first of these tasks changed from what it was to what is asked. */
function changing(
  tasks: readonly OwnTask[],
  [was, task]: readonly [Partial<TaskDraft>, Partial<TaskDraft>],
): TasksWritten {
  return changedTask(makeHeldTasks(tasks), { ...makeTaskChanging(was, task), key: 'ACME-1' }, makeTaskSaver());
}

/** What a change of the labels leaves on the task, and its lines. */
function relabelled(had: string[] | null, labels: string[] | null): unknown[] {
  const { tasks, lines } = changing(labelledOnes(had), [{ labels: had }, { labels }]);
  return [(tasks[0]?.draft ?? { labels: had }).labels, lines.map(({ change }) => change)];
}

/** The line of labels changed so. */
const line = (from: string[] | null, to: string[] | null): object => ({
  ...{ field: 'labels', from, to },
  ...makeChangeMade(),
});

test('AC2: a task made takes the spelling in use on the tasks its maker sees, and only on those', () => {
  const asked = { ...makeTaskAdding({ labels: ['LAUNCH', 'site', 'Later', 'later'] }), key: 'ACME-9' };
  const [seen, hidden] = [[], ['pier', 'ACME-3']].map(
    (unseen) => madeTask(makeHeldTasks(labelledOnes(null)), asked, makeTaskSaver(unseen)).tasks[0]?.draft.labels,
  );
  assert.deepEqual(
    [seen, hidden],
    [
      ['Launch', 'Site', 'Later'],
      ['Launch', 'site', 'Later'],
    ],
  );
});

test('AC2: a label on a task made since the plan was read is in use for whoever sees its project', () => {
  const asked = { ...makeTaskAdding({ labels: ['LAUNCH'] }), key: 'ACME-9' };
  const { tasks } = madeTask(makeHeldTasks(labelledOnes(null)), asked, makeTaskSaver(['ACME-2']));
  assert.deepEqual(tasks[0]?.draft.labels, ['Launch']);
});

test('AC2: a task gone to a project its maker does not see since the plan was read lends its spelling no more', () => {
  const asked = { ...makeTaskAdding({ labels: ['LAUNCH', 'site'] }), key: 'ACME-9' };
  const { tasks } = madeTask(makeHeldTasks(labelledOnes(null)), asked, makeTaskSaver(['pier']));
  assert.deepEqual(tasks[0]?.draft.labels, ['Launch', 'site']);
});

test.each<[string, Partial<TaskDraft>, Partial<TaskDraft>]>([
  ['priority', { priority: 'high' }, { priority: 'low' }],
  ['labels', { labels: ['Site'] }, { labels: ['Launch'] }],
])('AC4: a change of the %s of a task that became a sub-task since it was read is told as such', (_name, was, task) => {
  const tasks = [makeOwnTask('ACME-2'), makeOwnTask('ACME-1', { kind: 'subtask', parent: 'ACME-2' })];
  assert.throws(() => changing(tasks, [was, task]), new TaskMovedOnError('ACME-1'));
});

test('AC4: a change that says nothing of the labels and the priority leaves both as they are', () => {
  const tasks = [makeOwnTask('ACME-1', { priority: 'high', labels: ['Site'] })];
  const {
    tasks: [now],
    lines,
  } = changing(tasks, [{ title: 'Checkout' }, { title: 'Pay' }]);
  assert.deepEqual([now?.draft.priority, now?.draft.labels, lines.length], ['high', ['Site'], 1]);
});

test('AC4: a change of the labels is one line with both whole lists, none left told as none', () => {
  assert.deepEqual(
    [relabelled(null, ['LAUNCH']), relabelled(['Launch', 'Site'], ['Site']), relabelled(['Site'], [])],
    [
      [['Launch'], [line(null, ['Launch'])]],
      [['Site'], [line(['Launch', 'Site'], ['Site'])]],
      [null, [line(['Site'], null)]],
    ],
  );
});

test('AC4: labels in another order, or said again in other capitals, are no change and no line', () => {
  const same = [
    relabelled(['Launch', 'Site'], ['Site', 'Launch']),
    relabelled(['Launch'], ['LAUNCH ']),
    relabelled(null, [' ']),
  ];
  assert.deepEqual(same, [
    [['Launch', 'Site'], []],
    [['Launch'], []],
    [null, []],
  ]);
});

test('AC2: a label on the task alone may be written anew, whatever the task itself has', () => {
  assert.deepEqual(relabelled(['later'], ['Later']), [['Later'], [line(['later'], ['Later'])]]);
});

test('AC6: labels asked for again once they are kept are no conflict, and others are', () => {
  const kept = labelledOnes(['Launch']);
  assert.deepEqual(changing(kept, [{ labels: null }, { labels: [' launch'] }]).lines, []);
  assert.throws(() => changing(kept, [{ labels: null }, { labels: ['Later'] }]), TaskMovedOnError);
});

test('AC4: a task that becomes a sub-task loses both, each with its line, and is refused one that is asked for', () => {
  const tasks = [makeOwnTask('ACME-1', { priority: 'high', labels: ['Site'] }), makeOwnTask('ACME-2')];
  const [was, to] = [
    { kind: 'task', parent: null },
    { kind: 'subtask', parent: 'ACME-2' },
  ];
  const {
    tasks: [now],
    lines,
  } = changing(tasks, [was, to]);
  assert.deepEqual([now?.draft.priority, now?.draft.labels], [null, null]);
  assert.deepEqual(
    lines.map(({ change }) => change.field),
    ['type', 'parent', 'priority', 'labels'],
  );
  const asked = (over: Partial<TaskDraft>) => () =>
    changing(tasks, [
      { ...was, priority: 'high', labels: ['Site'] },
      { ...to, priority: null, labels: null, ...over },
    ]);
  assert.throws(asked({ priority: 'low' }), { field: 'priority', kind: 'level' });
  assert.throws(asked({ labels: ['Site'] }), { field: 'labels', kind: 'level' });
  assert.doesNotThrow(asked({}));
});

test('AC1: a sub-task that becomes a task is of the usual priority until one is chosen', () => {
  const tasks = [makeOwnTask('ACME-1', { kind: 'subtask', parent: 'ACME-2' }), makeOwnTask('ACME-2')];
  const {
    tasks: [now],
  } = changing(tasks, [
    { kind: 'subtask', parent: 'ACME-2' },
    { kind: 'task', parent: null },
  ]);
  assert.deepEqual([now?.draft.priority, now?.draft.labels], ['normal', null]);
});
