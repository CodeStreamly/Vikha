// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a task kept in Vikha and changing one: what is kept, the lines of its history, the days the server sets, and
 * every refusal by its field and its kind (#28).
 */
import assert from 'node:assert/strict';
import type { TaskDraft, WorkMeaning } from '@vikha/domain';
import { test } from 'vitest';
import type { OwnTask, TasksHeld } from '../../src/domain/ownTasks.ts';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import { TaskMovedOnError, TaskRefusedError, TaskUnseenError } from '../../src/domain/taskRefusals.ts';
import {
  makeFamily,
  makeHarborDraft,
  makeHeldTasks,
  makeOwnTask,
  makeTaskSaver,
  makeTaskAdding,
  makeTaskChanging,
  makeWholeDraft,
  NOW,
} from '../ownTasks.ts';
import { makeLumenWork, makeWorkType } from '../work.ts';

/** The one task a new one is kept as. */
function kept(asked = makeTaskAdding(), held = makeHeldTasks()): OwnTask | undefined {
  return madeTask(held, { ...asked, key: 'ACME-9' }, makeTaskSaver()).tasks[0];
}

/** The task asked for, refused. */
const refusedNew =
  (over: Partial<TaskDraft>, hidden: readonly string[] = [], held = makeHeldTasks()) =>
  (): unknown =>
    madeTask(held, { ...makeTaskAdding(over), key: 'ACME-9' }, makeTaskSaver(hidden));

/** These fields of the task changed from what it says to what is asked. */
function changing(key: string, task: Partial<TaskDraft>, held: TasksHeld = makeHeldTasks(), hidden: string[] = []) {
  const draft = held.tasks.find((one) => one.key === key)?.draft ?? makeHarborDraft();
  const was = Object.fromEntries(Object.entries(draft).filter(([field]) => field in task));
  return changedTask(held, { ...makeTaskChanging(was, task), key }, makeTaskSaver(hidden));
}

/** One sub-task of the family, of this meaning's status, with this said of it. */
function makeSub(draft: Partial<TaskDraft>, over: Partial<OwnTask> = {}): TasksHeld {
  const [launch, checkout] = makeFamily();
  assert.ok(launch !== undefined && checkout !== undefined);
  return makeHeldTasks([
    launch,
    checkout,
    makeOwnTask('ACME-3', { kind: 'subtask', parent: 'ACME-2', ...draft }, over),
  ]);
}

test('AC2: a task is kept under its key as asked, what was left out empty, with who made it, when and why', () => {
  const task = kept(makeTaskAdding({ title: ' Pay ', assignee: 'dev-1' }, ' agreed '));
  const made = { by: 'pm-1', at: NOW, comment: 'agreed' };
  assert.deepEqual(task, makeOwnTask('ACME-9', { title: 'Pay', assignee: 'dev-1' }, { made }));
  assert.equal(kept(makeTaskAdding({}, '  '))?.made.comment, null);
});

test('AC2: making a task leaves its history empty and names it', () => {
  const { about, lines } = madeTask(makeHeldTasks(), { ...makeTaskAdding(), key: 'ACME-9' }, makeTaskSaver());
  assert.deepEqual([about, lines], ['ACME-9', []]);
});

test.each<[Partial<TaskDraft>, string, string]>([
  [{ title: ' ' }, 'title', 'empty'],
  [{ project: null }, 'project', 'empty'],
  [{ kind: 'nothing' }, 'kind', 'gone'],
  [{ state: 'nothing' }, 'state', 'gone'],
  [{ start: '2026-12-10', due: '2026-12-09' }, 'due', 'beforeStart'],
  [{ notBefore: '2026-12-10', notAfter: '2026-12-09' }, 'notAfter', 'beforeNotBefore'],
  [{ blocks: ['ACME-9'] }, 'blocks', 'self'],
  [{ assignee: 'nobody' }, 'assignee', 'gone'],
  [{ kind: 'epic', owner: 'nobody' }, 'owner', 'gone'],
  [{ kind: 'subtask', parent: 'ACME-2', estimate: -1 }, 'estimate', 'number'],
  [{ project: 'site' }, 'project', 'project'],
  [{ kind: 'subtask' }, 'parent', 'empty'],
])('AC6: a task asked for with %j is refused at %s as «%s»', (over, field, kind) => {
  assert.throws(refusedNew(over), (error) => {
    assert.ok(error instanceof TaskRefusedError);
    assert.deepEqual([error.field, error.kind], [field, kind]);
    return true;
  });
});

test('AC6: a status tasks of the type do not go through is refused', () => {
  const work = { ...makeLumenWork(), types: [makeWorkType({ statuses: ['done'] })] };
  const held = makeHeldTasks([], work);
  const [status] = work.statuses;
  assert.throws(refusedNew({ kind: 'own-type', state: status?.id ?? '' }, [], held), {
    field: 'state',
    kind: 'status',
  });
});

test('AC6: a project and a task the person does not see are told as ones there are none of', () => {
  assert.throws(refusedNew({ project: 'pier' }, ['pier']), new TaskUnseenError('pier'));
  assert.throws(refusedNew({ blocks: ['AC-1', 'AC-2'] }, ['AC-2']), new TaskUnseenError('AC-2'));
  assert.throws(() => changing('ACME-2', { title: 'Pay' }, makeHeldTasks(), ['harbor']), new TaskUnseenError('ACME-2'));
  assert.throws(() => changing('ACME-2', { blocks: ['AC-2'] }, makeHeldTasks(), ['AC-2']), new TaskUnseenError('AC-2'));
  assert.throws(
    () => changing('ACME-404', { title: 'Pay' }, makeHeldTasks(), ['ACME-404']),
    new TaskUnseenError('ACME-404'),
  );
});

test('AC6: a task a tracker keeps is not changed here', () => {
  assert.throws(() => changing('AC-6', { title: 'Pay' }), { field: 'project', kind: 'project' });
});

test('AC3: each field that changes gets its line, with who, when and why, and no other field does', () => {
  const asked = makeTaskChanging({ title: 'Checkout', due: null }, { title: 'Pay', due: '2026-12-20' }, 'agreed');
  const { about, tasks, lines } = changedTask(makeHeldTasks(), { ...asked, key: 'ACME-2' }, makeTaskSaver());
  const why = { by: 'pm-1', at: NOW, comment: 'agreed' };
  assert.deepEqual(
    [about, tasks.map(({ draft }) => [draft.title, draft.due]), lines],
    [
      'ACME-2',
      [['Pay', '2026-12-20']],
      [
        { key: 'ACME-2', change: { field: 'title', from: 'Checkout', to: 'Pay', ...why } },
        { key: 'ACME-2', change: { field: 'due', from: null, to: '2026-12-20', ...why } },
      ],
    ],
  );
});

test('AC3: another title of a blocked task is told alone, and nothing of its status', () => {
  const held = makeHeldTasks([makeOwnTask('ACME-1', { state: 'blocked', blockedNote: 'The bank' })]);
  assert.deepEqual(
    changing('ACME-1', { title: 'Pay' }, held).lines.map(({ change }) => change.field),
    ['title'],
  );
});

test('a change that says what the task said keeps nothing and leaves no line', () => {
  assert.deepEqual(changing('ACME-2', { title: 'Checkout' }), { about: 'ACME-2', tasks: [], lines: [] });
});

test('AC3: a field somebody else changed since is refused; a change of another goes through', () => {
  const stale = makeTaskChanging({ title: 'Cart' }, { title: 'Pay' });
  assert.throws(
    () => changedTask(makeHeldTasks(), { ...stale, key: 'ACME-2' }, makeTaskSaver()),
    new TaskMovedOnError('ACME-2'),
  );
  assert.equal(changing('ACME-2', { due: '2026-12-20' }).lines.length, 1);
});

test.each<[string, Partial<TaskDraft>, Partial<TaskDraft>, string[]]>([
  ['the same again', { title: 'Cart' }, { title: 'Checkout' }, []],
  ['the same again with spaces around', { title: 'Cart' }, { title: ' Checkout ' }, []],
  [
    'the same again beside another field',
    { title: 'Cart', due: null },
    { title: 'Checkout', due: '2026-12-20' },
    ['due'],
  ],
])('AC3: a change that asks %s is no conflict and leaves no line of what is so already', (_name, was, task, fields) => {
  const { lines } = changedTask(makeHeldTasks(), { ...makeTaskChanging(was, task), key: 'ACME-2' }, makeTaskSaver());
  assert.deepEqual(
    lines.map(({ change }) => change.field),
    fields,
  );
});

test('AC3: hours changed on a task that became a milestone since are told as such, never dropped unsaid', () => {
  const held = makeHeldTasks([makeOwnTask('ACME-1', { kind: 'epic' })]);
  const asked = { ...makeTaskChanging({ estimate: 5 }, { estimate: 8 }), key: 'ACME-1' };
  assert.throws(() => changedTask(held, asked, makeTaskSaver()), new TaskMovedOnError('ACME-1'));
});

test.each<[string, Partial<TaskDraft>, Partial<TaskDraft>]>([
  ['words', { description: 'By card' }, { description: '' }],
  ['a list', { criteria: ['It is paid'] }, { criteria: [] }],
  ['a person', { assignee: 'dev-1' }, { assignee: null }],
])('AC3: %s somebody else took away too are no conflict and leave no line', (_name, was, task) => {
  const asked = { ...makeTaskChanging(was, task), key: 'ACME-2' };
  assert.deepEqual(changedTask(makeHeldTasks(), asked, makeTaskSaver()).lines, []);
});

test('AC7: a task is changed by a key it had', () => {
  const held = makeHeldTasks([makeOwnTask('NEW-1', {}, { formerKeys: ['ACME-1'] })]);
  const asked = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  assert.equal(changedTask(held, { ...asked, key: 'ACME-1' }, makeTaskSaver()).about, 'NEW-1');
});

test.each<[string, string, string | null, string | null]>([
  ['todo', 'done', null, '2026-12-03'],
  ['todo', 'canceled', null, '2026-12-03'],
  ['done', 'canceled', '2026-11-30', '2026-11-30'],
  ['canceled', 'todo', '2026-11-30', null],
  ['done', 'progress', '2026-11-30', null],
])('AC5: from %s to %s a task closed on %s is closed on %s', (from, to, was, closed) => {
  const held = makeHeldTasks([makeOwnTask('ACME-1', { state: from }, { closed: was })]);
  const { tasks } = changing('ACME-1', { state: to }, held);
  assert.deepEqual([tasks.length, tasks[0]?.closed], [1, closed]);
});

test('AC5: a task cancelled leaves the tasks under it as they were', () => {
  const { tasks, lines } = changing('ACME-2', { state: 'canceled' });
  assert.deepEqual([tasks.map(({ key }) => key), lines.length], [['ACME-2'], 1]);
});

test.each<[WorkMeaning, string | null]>([
  ['blocked', '2026-12-03'],
  ['progress', '2026-12-03'],
  ['canceled', null],
])(
  'AC2: a sub-task of 8 hours gone to %s has its estimate fixed on %s, and no hours left that nobody said',
  (state, day) => {
    const { tasks } = changing('ACME-3', { state }, makeSub({ estimate: 8 }));
    const [task] = tasks;
    assert.deepEqual([task?.draft.remaining, task?.estimateAt], [null, day]);
  },
);

test('AC3: work started with an estimate gets the line of its status alone: nobody said the hours left', () => {
  const { lines } = changing('ACME-3', { state: 'progress' }, makeSub({ estimate: 8 }));
  assert.deepEqual(
    lines.map(({ change }) => [change.field, change.from, change.to]),
    [['status', 'To Do', 'In Progress']],
  );
});

test('AC2: an estimate is given to work going already, and changes no more from then on', () => {
  const given = changing('ACME-3', { estimate: 5 }, makeSub({ state: 'progress' }));
  assert.deepEqual([given.tasks[0]?.estimateAt, given.tasks[0]?.draft.remaining], ['2026-12-03', null]);
  const fixed = makeSub({ state: 'progress', estimate: 5, remaining: 5 }, { estimateAt: '2026-12-02' });
  assert.throws(() => changing('ACME-3', { estimate: 6 }, fixed), { field: 'estimate', kind: 'fixed' });
  const left = changing('ACME-3', { remaining: 2 }, fixed);
  assert.deepEqual([left.tasks[0]?.draft.remaining, left.tasks[0]?.estimateAt], [2, '2026-12-02']);
});

test('the estimate of work put back and started again stays fixed on its first day', () => {
  const held = makeSub({ state: 'todo', estimate: 5, remaining: 3 }, { estimateAt: '2026-12-01' });
  assert.equal(changing('ACME-3', { state: 'progress' }, held).tasks[0]?.estimateAt, '2026-12-01');
});

test('hours left nobody said are compared as shown, stay unsaid when sent back so, and are told from there', () => {
  const held = makeSub({ state: 'progress', estimate: 5 }, { estimateAt: '2026-12-01' });
  const sent = (remaining: number): unknown => {
    const asked = makeTaskChanging({ remaining: 5, title: 'Checkout' }, { remaining, title: 'Pay' });
    const { tasks, lines } = changedTask(held, { ...asked, key: 'ACME-3' }, makeTaskSaver());
    return [tasks[0]?.draft.remaining, lines.map(({ change }) => [change.field, change.from, change.to])];
  };
  const title = ['title', 'Checkout', 'Pay'];
  assert.deepEqual(
    [sent(5), sent(2)],
    [
      [null, [title]],
      [2, [title, ['remaining', 5, 2]]],
    ],
  );
});

test('AC6: what a task blocks that its person does not see is neither compared nor lost', () => {
  const held = makeHeldTasks([makeOwnTask('ACME-1', { blocks: ['AC-1', 'AC-2'] })]);
  const asked = makeTaskChanging({ blocks: ['AC-1'] }, { blocks: ['AC-3'] });
  const { tasks } = changedTask(held, { ...asked, key: 'ACME-1' }, makeTaskSaver(['AC-2']));
  assert.deepEqual(tasks[0]?.draft.blocks, ['AC-3', 'AC-2']);
});

test('AC1: a task sent to another project takes every task under it along, each with its line', () => {
  const { tasks, lines } = changing('ACME-1', { project: 'pier' });
  assert.deepEqual(
    tasks.map(({ key, draft }) => [key, draft.project, draft.parent]),
    [
      ['ACME-1', 'pier', null],
      ['ACME-2', 'pier', 'ACME-1'],
      ['ACME-3', 'pier', 'ACME-2'],
    ],
  );
  assert.deepEqual(
    lines.map(({ key, change }) => [key, change.field, change.from, change.to]),
    ['ACME-1', 'ACME-2', 'ACME-3'].map((key) => [key, 'project', 'harbor', 'pier']),
  );
});

test('who took a task off the agents is kept with the time, and forgotten when it is given back', () => {
  const off = changing('ACME-2', { agents: false }).tasks[0];
  assert.deepEqual(off?.agentsBy, { by: 'pm-1', at: NOW });
  const long = makeHeldTasks([
    makeOwnTask('ACME-1', { agents: false }, { agentsBy: { by: 'dev-1', at: '2026-12-01T09:00' } }),
  ]);
  assert.equal(changing('ACME-1', { title: 'Pay' }, long).tasks[0]?.agentsBy?.by, 'dev-1');
  assert.equal(changing('ACME-1', { agents: null }, long).tasks[0]?.agentsBy, null);
});

test('AC2: a task keeps only what its level has', () => {
  const full = makeWholeDraft({ owner: 'dev-1' });
  const milestone = { ...full, kind: 'epic', priority: null, labels: null };
  const [over, task] = [kept(makeTaskAdding(milestone)), kept(makeTaskAdding(full))];
  assert.deepEqual(
    [over?.draft.owner, over?.draft.repo, over?.draft.ai, task?.draft.owner, task?.draft.repo, task?.draft.estimate],
    ['dev-1', null, null, null, 'acme/harbor', null],
  );
});
