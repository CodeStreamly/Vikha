// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priority a task is kept with: the one its project gives a new task when nobody chose, its own or the nearest when
 * it goes to another project, and one asked for only when its project works with it.
 *
 * @remarks
 * «Harbor» works with every priority of the workspace; «Pier» with `high` and `low`, `low` its new tasks'.
 */
import assert from 'node:assert/strict';
import type { TaskDraft } from '@vikha/domain';
import { test } from 'vitest';
import type { OwnTask, TasksHeld, TasksWritten } from '../../src/domain/ownTasks.ts';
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
import { makeChoice, makeKept } from '../priorities.ts';

/** These tasks, with what «Pier» chose. */
const held = (tasks: readonly OwnTask[] = []): TasksHeld =>
  makeHeldTasks(tasks, makeKept({ choices: new Map([['pier', makeChoice()]]) }));

/** The priority of a task made with this said of it. */
const made = (said: Partial<TaskDraft>): unknown =>
  madeTask(held(), { ...makeTaskAdding(said), key: 'ACME-9' }, makeTaskSaver()).tasks[0]?.draft.priority;

/** «Checkout» of the priority `was` says, changed as asked. */
function changed(
  [was, task]: readonly [Partial<TaskDraft>, Partial<TaskDraft>],
  beside: readonly OwnTask[] = [],
): TasksWritten {
  const tasks = [makeOwnTask('ACME-1', was), ...beside];
  return changedTask(held(tasks), { ...makeTaskChanging(was, task), key: 'ACME-1' }, makeTaskSaver());
}

test('#808 AC1: a task nobody chose a priority for gets the one its project gives a new task, a milestone none', () => {
  const asked = [
    {},
    { project: 'pier' },
    { project: 'pier', priority: null },
    { kind: 'epic' },
    { priority: 'critical' },
  ];
  assert.deepEqual(asked.map(made), ['normal', 'low', 'low', null, 'critical']);
});

test.each([
  ['nobody knows', { priority: 'gone' }, 'gone'],
  ['its project does not work with', { project: 'pier', priority: 'critical' }, 'project'],
])('#808 AC3: a priority %s is refused, made with or changed to', (_, said, kind) => {
  assert.throws(() => made(said), { field: 'priority', kind });
  const { priority, ...place } = { project: 'harbor', ...said };
  assert.throws(() => changed([{ ...place, priority: 'high' }, { priority }]), { field: 'priority', kind });
});

test('#808 AC4: a task that goes to another project keeps its priority where that one works with it, else takes the nearest', () => {
  const gone = (priority: string): unknown => {
    const { tasks, lines } = changed([{ project: 'harbor', priority }, { project: 'pier' }]);
    return [tasks[0]?.draft.priority, lines.map(({ change }) => [change.field, change.from, change.to])];
  };
  const project = ['project', 'harbor', 'pier'];
  assert.deepEqual(['high', 'critical', 'normal'].map(gone), [
    ['high', [project]],
    ['low', [project, ['priority', 'Critical', 'low']]],
    ['low', [project, ['priority', 'normal', 'low']]],
  ]);
});

test('#808 AC4: the tasks that go along with a milestone each take the nearest too, and keep the old name in a line', () => {
  const beside = [
    makeOwnTask('ACME-2', { parent: 'ACME-1', priority: 'critical' }),
    makeOwnTask('ACME-3', { parent: 'ACME-2', kind: 'subtask' }),
  ];
  const { tasks, lines } = changed([{ kind: 'epic', project: 'harbor' }, { project: 'pier' }], beside);
  assert.deepEqual(
    tasks.map(({ draft }) => draft.priority),
    [null, 'low', null],
  );
  assert.deepEqual(
    lines.filter(({ change }) => change.field === 'priority'),
    [{ key: 'ACME-2', change: { field: 'priority', from: 'Critical', to: 'low', ...makeChangeMade() } }],
  );
});

test('#808 AC4: a task sent to another project with a priority chosen for it takes that one, refused where it is not there', () => {
  const sent = (priority: string): TasksWritten =>
    changed([
      { project: 'harbor', priority: 'normal' },
      { project: 'pier', priority },
    ]);
  assert.equal(sent('high').tasks[0]?.draft.priority, 'high');
  assert.throws(() => sent('critical'), { field: 'priority', kind: 'project' });
});

test('#808 AC3: a task of a priority its project does not work with is still renamed, and keeps it', () => {
  const was = { project: 'pier', priority: 'critical', title: 'Checkout' };
  const { tasks, lines } = changed([was, { title: 'Pay' }]);
  assert.deepEqual([tasks[0]?.draft.priority, lines.map(({ change }) => change.field)], ['critical', ['title']]);
});

test('#808 AC3: a task made a milestone of another project gives up its priority, one that project does not work with too', () => {
  const was = { project: 'harbor', kind: 'task', priority: 'critical' };
  const { tasks } = changed([was, { project: 'pier', kind: 'epic' }]);
  assert.deepEqual([tasks[0]?.draft.project, tasks[0]?.draft.priority], ['pier', null]);
});

test('#808 AC1: a priority taken back is the one a new task gets, and asked for again is no conflict', () => {
  const { tasks } = changed([{ priority: 'high' }, { priority: null }]);
  assert.equal(tasks[0]?.draft.priority, 'normal');
  const again = { ...makeTaskChanging({ priority: 'high' }, { priority: null }), key: 'ACME-1' };
  const [normal, low] = ['normal', 'low'].map((priority) => held([makeOwnTask('ACME-1', { priority })]));
  assert.ok(normal !== undefined && low !== undefined);
  assert.deepEqual(changedTask(normal, again, makeTaskSaver()).lines, []);
  assert.throws(() => changedTask(low, again, makeTaskSaver()), TaskMovedOnError);
});
