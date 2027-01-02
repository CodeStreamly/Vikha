// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The use cases of the tasks kept in Vikha: who may make one at all, and a task found by a key it had (#28). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { OwnTasksService, TaskSaved } from '../../src/application/ownTasks.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { ownTasksOver } from '../../src/application/workspaceRecords.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { HeldByMany, keeping } from '../heldByMany.ts';
import { MemoryTasks, tasksOver } from '../memoryTasks.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeOwnTask, makeTaskAdding, makeTaskChanging, makeTold } from '../ownTasks.ts';
import { MemoryProjects } from '../projects.ts';
import { MemoryPayments } from '../support.ts';
import { taskAskerBy } from '../savers.ts';

/** The workspace at `lumen-works`, which reads these projects of its tracker alone. */
function lumenWorks(projects: string[]): Workspace {
  const kept = { ...makeKeptWorkspace(), address: 'lumen-works' };
  const tracker = { ...kept.settings.tracker, projects };
  return { ...kept, settings: { ...kept.settings, tracker } };
}

/** The tasks of «Harbor»: one alone, called by another key before. */
function harborTasks(): { readonly store: MemoryTasks; readonly tasks: OwnTasksService } {
  const projects = new MemoryProjects([makeHarbor()]);
  const ownTasks = new MemoryTasks(undefined, projects);
  const task = makeOwnTask('NEW-1', {}, { formerKeys: ['OLD-1'] });
  ownTasks.kept.set('NEW-1', { ...makeTold(task), task });
  const sources = { ...makePlanSources(new MemoryPayments()), projects, ownTasks };
  return { store: ownTasks, tasks: tasksOver(ownTasks, { plans: new PlanService(sources), clock: sources.clock }) };
}

/** That task called «Pay» by dev-1, no other field of it said. */
function calledPay(tasks: OwnTasksService): Promise<TaskSaved> {
  return tasks.changeSaid(taskAskerBy('dev-1'), 'NEW-1', { task: { title: 'Pay' }, comment: null });
}

test('AC6: one the plan does not name makes no task, and nothing is kept', async () => {
  const { store, tasks } = harborTasks();
  await assert.rejects(tasks.add(taskAskerBy('nobody'), makeTaskAdding()), RefusedError);
  assert.deepEqual([...store.kept.keys()], ['NEW-1']);
});

test('AC3: a line an agent made for a person is signed with it, one of the person’s own names no agent', async () => {
  const { store, tasks } = harborTasks();
  await tasks.change(taskAskerBy('dev-1'), 'NEW-1', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
  await tasks.changeSaid({ ...taskAskerBy('dev-1'), agent: 'Agent' }, 'NEW-1', {
    task: { title: 'Cart' },
    comment: null,
  });
  const lines = store.kept.get('NEW-1')?.history ?? [];
  assert.deepEqual(
    lines.map((line) => ['agent' in line, line.agent, line.by]),
    [
      [false, undefined, 'dev-1'],
      [true, 'Agent', 'dev-1'],
    ],
  );
});

test('a link an agent makes for a person is kept under a new id, signed with it in the link and in both histories', async () => {
  const { store, tasks } = harborTasks();
  await tasks.add(taskAskerBy('dev-1'), makeTaskAdding());
  const link = { kind: 'related', from: 'ACME-1', to: 'OLD-1' };
  await tasks.links.add({ ...taskAskerBy('dev-1'), agent: 'Agent' }, { link, comment: ' Same words ' });
  const { links } = await store.all();
  const lines = ['ACME-1', 'NEW-1'].flatMap((key) => store.kept.get(key)?.history ?? []);
  const made = { by: 'dev-1', at: '2026-12-03T14:05', agent: 'Agent' };
  assert.deepEqual(links, [{ id: 'link-1', kind: 'related', from: 'ACME-1', to: 'NEW-1', ...made }]);
  assert.deepEqual(
    lines.map(({ from, to, by, agent, comment }) => [from, to, by, agent, comment]),
    [
      [null, 'NEW-1', 'dev-1', 'Agent', 'Same words'],
      [null, 'ACME-1', 'dev-1', 'Agent', 'Same words'],
    ],
  );
});

test('AC2: a task an agent made for a person says so, one of the person’s own names no agent', async () => {
  const { store, tasks } = harborTasks();
  await tasks.add(taskAskerBy('dev-1'), makeTaskAdding());
  const task = { title: 'Pay', project: 'Harbor' };
  await tasks.addSaid({ ...taskAskerBy('dev-1'), agent: 'Agent' }, { task, comment: 'agreed' });
  assert.deepEqual(
    ['ACME-1', 'ACME-2'].map((key) => store.kept.get(key)?.task.made),
    [
      { by: 'dev-1', at: '2026-12-03T14:05', comment: null },
      { by: 'dev-1', at: '2026-12-03T14:05', comment: 'agreed', agent: 'Agent' },
    ],
  );
});

test('AC7: a comment by a key the task had is said on the task it is now, and it is told which one it is', async () => {
  const { tasks } = harborTasks();
  await tasks.comment(taskAskerBy('pm-1'), 'NEW-1', { text: 'Ready?' });
  const { item, comment } = await tasks.comment(taskAskerBy('dev-1'), 'OLD-1', { text: 'Yes' });
  assert.deepEqual([item.key, item.comments?.map(({ text }) => text)], ['NEW-1', ['Ready?', 'Yes']]);
  assert.deepEqual(comment, { id: 'said-2', at: '2026-12-03T14:05', to: null });
});

test('AC2: a change says the fields it changed itself, and no key the task was given before it', async () => {
  const { store, tasks } = harborTasks();
  await tasks.read(taskAskerBy('dev-1'), 'NEW-1');
  store.kept.clear();
  const task = makeOwnTask('NOW-1', {}, { formerKeys: ['OLD-1', 'NEW-1'] });
  store.kept.set('NOW-1', { ...makeTold(task), task });
  const { item, fields } = await calledPay(tasks);
  assert.deepEqual([item.key, item.title, fields], ['NOW-1', 'Pay', [{ field: 'title', isByVikha: false }]]);
});

test('AC2: a field somebody else changed too in the same moment is told as it stands, and no other of theirs is', async () => {
  const { store, tasks } = harborTasks();
  const change = store.change.bind(store);
  store.change = async (...asked) => {
    const key = await change(...asked);
    const task = makeOwnTask(key, { title: 'Cart', due: '2026-12-20' });
    store.kept.set(key, { ...makeTold(task), task });
    return key;
  };
  const { item, fields } = await calledPay(tasks);
  assert.deepEqual([item.title, item.due, fields], ['Cart', '2026-12-20', [{ field: 'title', isByVikha: false }]]);
});

test.each<[string, Workspace | null, string]>([
  ['made of the workspace’s address', lumenWorks([]), 'LW-1'],
  ['none of a project the workspace chose of its tracker', lumenWorks(['LW']), 'LUME-1'],
  ['still two letters where there is no workspace to name', null, 'AA-1'],
])('AC1: the first key starts with letters %s', async (_name, workspace, key) => {
  const projects = new MemoryProjects([makeHarbor()]);
  const ownTasks = new MemoryTasks(undefined, projects);
  const sources = { ...makePlanSources(new MemoryPayments()), projects, ownTasks };
  const around = { workspace, tasks: sources.tasks, plans: new PlanService(sources), clock: sources.clock };
  const { item } = await ownTasksOver(ownTasks, around).add(taskAskerBy('dev-1'), makeTaskAdding());
  assert.equal(item.key, key);
});

test('AC4, AC6: a task gone since the plan was built is not found by a comment and by a change', async () => {
  const { store, tasks } = harborTasks();
  await tasks.comment(taskAskerBy('dev-1'), 'NEW-1', { text: 'Ready?' });
  store.kept.clear();
  const gone = { name: 'NotFoundError', message: 'NEW-1' };
  await assert.rejects(tasks.comment(taskAskerBy('dev-1'), 'NEW-1', { text: 'Hi' }), gone);
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  await assert.rejects(tasks.change(taskAskerBy('dev-1'), 'NEW-1', change), gone);
});

test('a task another server of the workspace made since this one drew the plan is commented on here', async () => {
  const held = new HeldByMany();
  const sources = held.sources();
  const plans = new PlanService(sources);
  await plans.last();
  await held.told(keeping('ACME-2'));
  const tasks = tasksOver(held.tasks, { plans, clock: sources.clock });
  const { item } = await tasks.comment(taskAskerBy('dev-1'), 'ACME-2', { text: 'Ready?' });
  assert.deepEqual([item.key, item.comments?.map(({ text }) => text)], ['ACME-2', ['Ready?']]);
});

test('a task that is not among those the asker sees is not found', async () => {
  const { tasks } = harborTasks();
  await assert.rejects(tasks.read(taskAskerBy('dev-1'), 'NEW-9'), { name: 'NotFoundError', message: 'NEW-9' });
});
