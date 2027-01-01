// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change of a task kept in Vikha does not ask about stands as it is, right by now or not; and what a change of
 * its type alone does to its status and its estimate (#28).
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type TaskDraft, type WorkLists } from '@vikha/domain';
import { test } from 'vitest';
import type { OwnTask, TasksWritten } from '../../src/domain/ownTasks.ts';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import { TaskUnseenError } from '../../src/domain/taskRefusals.ts';
import { makeHeldTasks, makeOwnTask, makeSight, makeTaskAdding, makeTaskChanging, makeTaskSaver } from '../ownTasks.ts';

/** The usual lists with bugs that go through «To Do» and «Done» alone. */
const FEW: WorkLists = {
  ...USUAL_WORK,
  types: USUAL_WORK.types.map((type) => (type.id === 'bug' ? { ...type, statuses: ['todo', 'done'] } : type)),
};

/** What a change of these fields of the task keeps, the tasks being this one and a task of «Harbor» under no other. */
function changed(task: OwnTask, asked: Partial<TaskDraft>, work = USUAL_WORK): TasksWritten {
  const was = Object.fromEntries(Object.entries(task.draft).filter(([field]) => field in asked));
  const held = makeHeldTasks([makeOwnTask('ACME-1'), task], work);
  return changedTask(held, { ...makeTaskChanging(was, asked), key: task.key }, makeTaskSaver());
}

test('AC3: a task in a status its type no longer goes through is still renamed', () => {
  const [bug] = changed(makeOwnTask('ACME-2', { kind: 'bug', state: 'review' }), { title: 'Pay' }, FEW).tasks;
  assert.deepEqual([bug?.draft.title, bug?.draft.state], ['Pay', 'review']);
});

test('AC6: another type alone is refused when its tasks do not go through the status', () => {
  const task = makeOwnTask('ACME-2', { state: 'review' });
  assert.throws(() => changed(task, { kind: 'bug' }, FEW), { field: 'state', kind: 'status' });
});

test('AC3: a task given to somebody who has left the plan since is still renamed, and given to nobody new of the kind', () => {
  const task = makeOwnTask('ACME-2', { assignee: 'gone-1' });
  assert.equal(changed(task, { title: 'Pay' }).tasks[0]?.draft.assignee, 'gone-1');
  assert.throws(() => changed(task, { assignee: 'gone-2' }), { field: 'assignee', kind: 'gone' });
});

test('AC3: a sub-task of a fixed estimate becomes a task, which has none, and a sub-task again with another', () => {
  const estimated = { kind: 'subtask', parent: 'ACME-1', state: 'progress', estimate: 5 };
  const sub = makeOwnTask('ACME-2', estimated, { estimateAt: '2026-12-01' });
  const [task] = changed(sub, { kind: 'task', parent: null, estimate: null }).tasks;
  assert.deepEqual([task?.draft.estimate, task?.estimateAt], [null, null]);
  const alone = makeOwnTask('ACME-2', { state: 'progress' });
  const [again] = changed(alone, { kind: 'subtask', parent: 'ACME-1', estimate: 8 }).tasks;
  assert.deepEqual([again?.draft.estimate, again?.estimateAt], [8, '2026-12-03']);
});

test('AC5: a sub-task cancelled before it began, and taken up again, tells of no hours nobody touched', () => {
  const sub = makeOwnTask('ACME-2', { kind: 'subtask', parent: 'ACME-1', estimate: 8 });
  const off = changed(sub, { state: 'canceled' });
  const [canceled] = off.tasks;
  assert.ok(canceled !== undefined);
  const told = [off, changed(canceled, { state: 'todo' })].map(({ lines }) => lines.map(({ change }) => change.field));
  assert.deepEqual(told, [['status'], ['status']]);
  assert.throws(() => changed(canceled, { estimate: 5 }), { field: 'estimate', kind: 'fixed' });
});

test('AC3: hours left that somebody took away from a sub-task going on are told as what is worked out again', () => {
  const going = { ...{ kind: 'subtask', parent: 'ACME-1', state: 'progress' }, estimate: 8, remaining: 3 };
  const { lines } = changed(makeOwnTask('ACME-2', going, { estimateAt: '2026-12-01' }), { remaining: null });
  assert.deepEqual(
    lines.map(({ change: { field, from, to } }) => [field, from, to]),
    [['remaining', 3, 8]],
  );
});

test('AC3: hours said to be left of work cancelled before it began are told as from none, not from its whole estimate', () => {
  const off = makeOwnTask('ACME-2', { kind: 'subtask', parent: 'ACME-1', state: 'canceled', estimate: 8 });
  const asked = { ...makeTaskChanging({ remaining: 8 }, { remaining: 3 }), key: 'ACME-2' };
  const { lines } = changedTask(makeHeldTasks([makeOwnTask('ACME-1'), off]), asked, makeTaskSaver());
  assert.deepEqual(
    lines.map(({ change: { field, from, to } }) => [field, from, to]),
    [['remaining', null, 3]],
  );
});

test('AC3: a task may block one just made that the plan does not show yet, where the person sees its project', () => {
  const late = makeTaskSaver(['ACME-1']);
  const asking = (project: string, hidden: string[]): TasksWritten => {
    const held = makeHeldTasks([makeOwnTask('ACME-1', { project }), makeOwnTask('ACME-2')]);
    const change = { ...makeTaskChanging({ blocks: [] }, { blocks: ['ACME-1'] }), key: 'ACME-2' };
    return changedTask(held, change, { ...late, sight: makeSight(['ACME-1', ...hidden]) });
  };
  assert.deepEqual(asking('harbor', []).tasks[0]?.draft.blocks, ['ACME-1']);
  assert.throws(() => asking('pier', ['pier']), new TaskUnseenError('ACME-1'));
  const making = { ...makeTaskAdding({ blocks: ['ACME-1'] }), key: 'ACME-3' };
  const made = madeTask(makeHeldTasks([makeOwnTask('ACME-1')]), making, late);
  assert.deepEqual(made.tasks[0]?.draft.blocks, ['ACME-1']);
});
