// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The use cases of the tasks kept in Vikha: who may make one at all, and a task found by a key it had (#28). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { OwnTasksService, TaskAsker } from '../../src/application/ownTasks.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { ownTasksOver } from '../../src/application/workspaceRecords.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { MemoryTasks, tasksOver } from '../memoryTasks.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeOwnTask, makeTaskAdding, makeTaskChanging, makeTold } from '../ownTasks.ts';
import { makeViewer } from '../planning.ts';
import { MemoryProjects } from '../projects.ts';
import { MemoryPayments } from '../support.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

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

/** Who asks, one who sees everything, recorded by this person of the plan. */
const askedBy = (by: string): TaskAsker => ({ viewer: makeViewer(ROLE_TEMPLATES.manager), by });

test('AC6: one the plan does not name makes no task, and nothing is kept', async () => {
  const { store, tasks } = harborTasks();
  await assert.rejects(tasks.add(askedBy('nobody'), makeTaskAdding()), RefusedError);
  assert.deepEqual([...store.kept.keys()], ['NEW-1']);
});

test('AC3: a line an agent made for a person is signed with it, one of the person’s own names no agent', async () => {
  const { store, tasks } = harborTasks();
  await tasks.change(askedBy('dev-1'), 'NEW-1', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
  await tasks.changeSaid({ ...askedBy('dev-1'), agent: 'Agent' }, 'NEW-1', { task: { title: 'Cart' }, comment: null });
  const lines = store.kept.get('NEW-1')?.history ?? [];
  assert.deepEqual(
    lines.map((line) => ['agent' in line, line.agent, line.by]),
    [
      [false, undefined, 'dev-1'],
      [true, 'Agent', 'dev-1'],
    ],
  );
});

test('AC2: a task an agent made for a person says so, one of the person’s own names no agent', async () => {
  const { store, tasks } = harborTasks();
  await tasks.add(askedBy('dev-1'), makeTaskAdding());
  const task = { title: 'Pay', project: 'Harbor' };
  await tasks.addSaid({ ...askedBy('dev-1'), agent: 'Agent' }, { task, comment: 'agreed' });
  assert.deepEqual(
    ['ACME-1', 'ACME-2'].map((key) => store.kept.get(key)?.task.made),
    [
      { by: 'dev-1', at: '2026-12-03T14:05', comment: null },
      { by: 'dev-1', at: '2026-12-03T14:05', comment: 'agreed', agent: 'Agent' },
    ],
  );
});

test('AC7: a comment by a key the task had is said on the task it is now', async () => {
  const { key, comments = [] } = await harborTasks().tasks.comment(askedBy('dev-1'), 'OLD-1', { text: 'Ready?' });
  assert.deepEqual([key, comments.map(({ text }) => text)], ['NEW-1', ['Ready?']]);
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
  const made = await ownTasksOver(ownTasks, around).add(askedBy('dev-1'), makeTaskAdding());
  assert.equal(made.key, key);
});

test('AC4, AC6: a task gone since the plan was built is not found by a comment and by a change', async () => {
  const { store, tasks } = harborTasks();
  await tasks.comment(askedBy('dev-1'), 'NEW-1', { text: 'Ready?' });
  store.kept.clear();
  const gone = { name: 'NotFoundError', message: 'NEW-1' };
  await assert.rejects(tasks.comment(askedBy('dev-1'), 'NEW-1', { text: 'Hi' }), gone);
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  await assert.rejects(tasks.change(askedBy('dev-1'), 'NEW-1', change), gone);
});

test('a task that is not among those the asker sees is not found', async () => {
  const { tasks } = harborTasks();
  await assert.rejects(tasks.read(askedBy('dev-1'), 'NEW-9'), { name: 'NotFoundError', message: 'NEW-9' });
});
