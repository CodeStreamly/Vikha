// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where a task kept in Vikha may stand: every pair of levels, another project, and a level changed under others (#28). */
import assert from 'node:assert/strict';
import type { TaskDraft } from '@vikha/domain';
import { test } from 'vitest';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import { allUnder, isTaskWhole, refusePlace, sightNow } from '../../src/domain/taskPlaces.ts';
import { TaskUnseenError } from '../../src/domain/taskRefusals.ts';
import {
  makeFamily,
  makeHeldTasks,
  makeHarborDraft,
  makeOwnTask,
  makeSight,
  makeTaskSaver,
  makeTaskAdding,
  makeTaskChanging,
} from '../ownTasks.ts';

/** The family, a milestone and a task beside it, and a task of «Pier». */
function makeBoth() {
  return makeHeldTasks([
    ...makeFamily(),
    makeOwnTask('ACME-4', { kind: 'epic' }),
    makeOwnTask('ACME-5'),
    makeOwnTask('ACME-6', { project: 'pier' }),
  ]);
}

/** A task of this type asked for under this one, and what it stands under once kept. */
function under(kind: string, parent: string | null, hidden: string[] = []): string | null | undefined {
  const asked = { ...makeTaskAdding({ kind, parent }), key: 'ACME-9' };
  return madeTask(makeBoth(), asked, makeTaskSaver(hidden)).tasks[0]?.draft.parent;
}

/** These fields of the task changed; what it stands under once kept. */
function moved(key: string, was: Partial<TaskDraft>, task: Partial<TaskDraft>): string | null | undefined {
  return changedTask(makeBoth(), { ...makeTaskChanging(was, task), key }, makeTaskSaver()).tasks[0]?.draft.parent;
}

test.each<[string, string | null, string | null]>([
  ['epic', null, null],
  ['epic', 'ACME-4', null],
  ['task', null, null],
  ['task', 'ACME-1', 'ACME-1'],
  ['subtask', 'ACME-2', 'ACME-2'],
])('AC1: a task of the type %s asked for under %s stands under %s', (kind, parent, stands) => {
  assert.equal(under(kind, parent), stands);
});

test.each<[string, string, string]>([
  ['task', 'ACME-2', 'level'],
  ['task', 'ACME-3', 'level'],
  ['subtask', 'ACME-1', 'level'],
  ['subtask', 'ACME-3', 'level'],
  ['subtask', 'ACME-6', 'project'],
  ['subtask', 'AC-6', 'project'],
])('AC6: a task of the type %s is refused under %s as «%s»', (kind, parent, why) => {
  assert.throws(() => under(kind, parent), { field: 'parent', kind: why });
});

test('AC6: a task over it that its person does not see is told as one there is none of', () => {
  assert.throws(() => under('subtask', 'ACME-6', ['pier']), new TaskUnseenError('ACME-6'));
  assert.throws(() => under('subtask', 'AC-404', ['AC-404']), new TaskUnseenError('AC-404'));
  assert.throws(() => under('subtask', 'ACME-404'), new TaskUnseenError('ACME-404'));
});

test('AC3: a sub-task goes under another task, and a task under another milestone or out of it', () => {
  assert.equal(moved('ACME-3', { parent: 'ACME-2' }, { parent: 'ACME-5' }), 'ACME-5');
  assert.equal(moved('ACME-2', { parent: 'ACME-1' }, { parent: 'ACME-4' }), 'ACME-4');
  assert.equal(moved('ACME-2', { parent: 'ACME-1' }, { parent: null }), null);
});

test('AC6: a task under another goes to another project only with that one', () => {
  const alone = (): unknown => moved('ACME-3', { project: 'harbor' }, { project: 'pier' });
  assert.throws(alone, { field: 'project', kind: 'parent' });
  const both = moved('ACME-3', { project: 'harbor', parent: 'ACME-2' }, { project: 'pier', parent: 'ACME-6' });
  assert.equal(both, 'ACME-6');
  const other = (): unknown => moved('ACME-3', { parent: 'ACME-2' }, { parent: 'ACME-6' });
  assert.throws(other, { field: 'parent', kind: 'project' });
});

test.each<[string, string, string]>([
  ['ACME-1', 'epic', 'task'],
  ['ACME-2', 'task', 'epic'],
  ['ACME-3', 'subtask', 'task'],
  ['ACME-3', 'subtask', 'epic'],
])('AC6: the type of %s goes from %s to %s only where its place allows it', (key, was, kind) => {
  assert.throws(() => moved(key, { kind: was }, { kind }), { field: 'kind', kind: 'level' });
});

test('a task alone becomes one of another level, and a sub-task one beside others once taken out', () => {
  assert.equal(moved('ACME-5', { kind: 'task' }, { kind: 'epic' }), null);
  assert.equal(moved('ACME-3', { kind: 'subtask', parent: 'ACME-2' }, { kind: 'bug', parent: 'ACME-1' }), 'ACME-1');
});

test('no project at all is told as one there is none of', () => {
  const placing = { held: makeBoth(), sight: makeSight(), asked: new Set(['project'] as const) };
  assert.throws(() => {
    refusePlace(placing, makeHarborDraft({ project: null }), 'task');
  }, new TaskUnseenError(''));
});

test('AC3: a change of the title alone asks nothing of where the task stands already', () => {
  const placing = { held: makeBoth(), sight: makeSight(['pier']), asked: new Set(['title'] as const) };
  const gone = makeHarborDraft({ project: 'pier', parent: 'ACME-3' });
  assert.doesNotThrow(() => {
    refusePlace(placing, gone, 'task');
  });
  assert.throws(() => {
    refusePlace({ ...placing, asked: new Set(['project'] as const) }, gone, 'task');
  }, new TaskUnseenError('pier'));
});

test('the tasks under one are all of them, down to the last', () => {
  const keys = ['ACME-1', 'ACME-2'].map((top) => allUnder(makeFamily(), top).map(({ key }) => key));
  assert.deepEqual(keys, [['ACME-2', 'ACME-3'], ['ACME-3']]);
});

test('the tasks under one are found in one pass over them all, however many there are', () => {
  let reads = 0;
  const counted = Array.from({ length: 50 }, (_, nth) => {
    const { draft, ...task } = makeOwnTask(`ACME-${String(nth + 1)}`, { parent: nth === 0 ? null : 'ACME-1' });
    return {
      ...task,
      get draft() {
        reads += 1;
        return draft;
      },
    };
  });
  assert.deepEqual([allUnder(counted, 'ACME-1').length, reads], [49, 50]);
});

test('a task that is not its person’s to read whole is still there where it is on their plan', () => {
  const sight = { ...makeSight(['ACME-3']), isWhole: () => false };
  const now = sightNow(makeBoth(), sight);
  assert.deepEqual(
    ['ACME-1', 'ACME-2', 'ACME-3'].map((key) => now.isSeen(key)),
    [true, true, false],
  );
});

test('a task kept in Vikha is judged as no invoice', () => {
  const sight = { ...makeSight(), isWhole: ({ invoice }: { readonly invoice?: boolean }) => invoice === false };
  assert.equal(isTaskWhole(makeHarborDraft(), sight), true);
});

test('a milestone made since the plan was built is there for whom its tasks are not whole, a task made since is not', () => {
  const sight = { ...makeSight(['ACME-4', 'ACME-5']), isWhole: () => false };
  const now = sightNow(makeBoth(), sight);
  assert.deepEqual([now.isSeen('ACME-4'), now.isSeen('ACME-5')], [true, false]);
});
