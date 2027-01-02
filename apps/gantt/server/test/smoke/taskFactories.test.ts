// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The defaults of the tasks kept in Vikha that the tests build on (`test/ownTasks.ts`, `test/memoryTasks.ts`). */
import assert from 'node:assert/strict';
import { EMPTY_TASK, TASK_FIELDS, taskChanged } from '@vikha/domain';
import { test } from 'vitest';
import type { TaskMaking } from '../../src/application/ports.ts';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import { MemoryTasks } from '../memoryTasks.ts';
import { MemoryWork } from '../memoryWork.ts';
import { makeHarbor } from '../ownProjects.ts';
import {
  makeAskedOnce,
  makeChangeMade,
  makeFamily,
  makeHeldTasks,
  makeMoved,
  makeOwnTask,
  makeTaskSaver,
  makeSight,
  makeTaskAdding,
  makeSaid,
  makeTaskChanging,
  makeTold,
  makeWholeDraft,
  NOW,
} from '../ownTasks.ts';
import { atAcme, MemoryProjects } from '../projects.ts';
import { makeMoving } from '../work.ts';

test('a task is «Checkout» of «Harbor», made by pm-1 and not started, unless said otherwise', () => {
  const task = makeOwnTask('ACME-7', { title: 'Pay' }, { closed: '2026-12-02' });
  assert.deepEqual(
    [task.key, task.draft.title, task.draft.project, task.draft.state, task.closed, task.made.by],
    ['ACME-7', 'Pay', 'harbor', 'todo', '2026-12-02', 'pm-1'],
  );
  assert.deepEqual(makeTold(task), { ...task, history: [], comments: [], changedAt: '2026-12-01T09:00' });
});

test('a whole draft says every field an empty one leaves out, and stands under no task unless one is said', () => {
  assert.deepEqual(taskChanged(EMPTY_TASK, makeWholeDraft({ parent: 'ACME-1' })), [...TASK_FIELDS]);
  assert.deepEqual([makeWholeDraft().parent, makeWholeDraft().state], [null, 'blocked']);
});

test('a task of these tests is of the usual priority where its type has one', () => {
  const kinds = ['epic', 'story', 'task', 'bug', 'subtask'];
  assert.deepEqual(
    kinds.map((kind) => makeOwnTask('ACME-7', { kind }).draft.priority),
    [null, 'normal', 'normal', 'normal', null],
  );
  assert.equal(makeOwnTask('ACME-7', { kind: 'epic', priority: 'low' }).draft.priority, 'low');
});

test('the family is a milestone, a task under it and a sub-task under that', () => {
  assert.deepEqual(
    makeFamily().map(({ key, draft }) => [key, draft.kind, draft.parent]),
    [
      ['ACME-1', 'epic', null],
      ['ACME-2', 'task', 'ACME-1'],
      ['ACME-3', 'subtask', 'ACME-2'],
    ],
  );
  const { tasks, work, projects, historyOf } = makeHeldTasks();
  assert.deepEqual([tasks.length, work, [...projects.keys()]], [3, USUAL_KEPT, ['harbor', 'pier']]);
  assert.deepEqual(historyOf('ACME-1'), []);
});

test('what is said is «Hi» of pm-1, and an id of its making is one the page sends', () => {
  const { find, ...said } = makeSaid({ key: 'ACME-2' });
  assert.deepEqual(said, { key: 'ACME-2', text: 'Hi', to: undefined, ...{ by: 'pm-1', at: NOW } });
  assert.equal(find(makeHeldTasks()).key, 'ACME-2');
  const { id, ...asked } = makeAskedOnce();
  assert.deepEqual([asked, id.length], [makeTaskAdding(), 36]);
});

test('a move is told by the chart’s words for the two statuses, by pm-1 now', () => {
  const means = { fromMeans: 'todo', toMeans: 'done' } as const;
  assert.deepEqual(makeMoved('todo', 'done'), {
    ...{ field: 'status', from: 'To Do', to: 'Done', ...means },
    ...makeChangeMade(),
  });
  assert.equal(makeMoved('todo', 'done', '2026-12-01T09:00').at, '2026-12-01T09:00');
});

test('one who saves is pm-1, who sees all but what is hidden', () => {
  const { isSeen, isElsewhere, isReached } = makeSight(['ACME-1', 'pier', 'AC-1']);
  assert.deepEqual(['ACME-2', 'AC-1', 'AC-2'].map(isElsewhere), [false, false, true]);
  assert.deepEqual(
    [isSeen('ACME-1'), isSeen('ACME-2'), isReached('pier'), isReached(null)],
    [false, true, false, false],
  );
  const { by, at } = makeTaskSaver();
  assert.deepEqual([by, at, makeChangeMade()], ['pm-1', NOW, { by, at, comment: null }]);
  assert.deepEqual(makeMoving(), { by, at });
});

/** The store in memory of a workspace that keeps «Harbor». */
const harborKept = (): MemoryTasks => new MemoryTasks(new MemoryWork(), new MemoryProjects([makeHarbor()]));

test('the store in memory numbers the tasks, makes one asked for twice once, and gives a refused number back', async () => {
  const store = harborKept();
  const [keys, project] = [await atAcme(), (): string => 'harbor'];
  const making = (title: string, asked: string | null): TaskMaking => ({
    ...{ keys, project, asked },
    make: (held, key) => madeTask(held, { ...makeTaskAdding({ title }), key }, makeTaskSaver()),
  });
  await assert.rejects(store.make(making('', null)));
  assert.deepEqual(
    [await store.make(making('Checkout', 'a')), await store.make(making('Cart', 'a'))],
    ['ACME-1', 'ACME-1'],
  );
});

test('the store in memory keeps the lines of a change and what is said', async () => {
  const store = harborKept();
  await store.change((held) => madeTask(held, { ...makeTaskAdding(), key: 'ACME-1' }, makeTaskSaver()), await atAcme());
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  await store.change((held) => changedTask(held, { ...change, key: 'ACME-1' }, makeTaskSaver()), await atAcme());
  await store.say(makeSaid());
  const kept = await store.say(makeSaid({ text: 'Yes', to: 'said-1' }));
  const [task] = (await store.all()).tasks;
  assert.deepEqual(
    [task?.key, task?.draft.title, task?.history.length, task?.comments.map(({ id, to }) => [id, to])],
    [
      'ACME-1',
      'Pay',
      1,
      [
        ['said-1', undefined],
        ['said-2', 'said-1'],
      ],
    ],
  );
  assert.deepEqual(kept, { key: 'ACME-1', id: 'said-2', to: 'said-1' });
  await assert.rejects(store.say(makeSaid({ key: 'ACME-9' })), { name: 'Error', message: 'No task or project ACME-9' });
});
