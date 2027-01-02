// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A status, a type or a priority that tasks have, removed in the vendored GanttApp itself over a server in memory: the
 * tasks are shown first, each gets the answer for all or its own, and the server is sent both with the keys shown.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_PRIORITIES, USUAL_WORK } from '@vikha/domain';
import { makeChoice, makePriority, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import type { PulledPlan } from '../../../src/application/ports.ts';
import { WorkRefusedError } from '../../../src/application/workRefusals.ts';
import { drawListsOpen } from '../../choosing.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { plan } from '../../fixtures.ts';
import { makeOwnTask, PROJECT } from '../../ownTasks.ts';
import { FakeWorkStore, makeKeptLists } from '../../workLists.ts';
import { openWorkSettings } from '../../workSettings.ts';

drawListsOpen(await openDesignSystem());

/** Another project of the workspace, which works with every priority. */
const SITE = { ...PROJECT, id: 'site', name: 'Site' };

const [HIGH] = USUAL_PRIORITIES.priorities;

/** So many high tasks of the shop, «Step 1» and on, the first of them Dana's. */
function makeHigh(count: number): ReturnType<typeof makeOwnTask>[] {
  return Array.from({ length: count }, (_, at) => {
    const n = String(at + 1);
    return makeOwnTask({ key: `AC-${n}`, title: `Step ${n}`, priority: 'high', assignee: at === 0 ? 'dev-1' : null });
  });
}

/** The question before «High» goes, which so many of the shop's tasks have; with `site`, one of that project's too. */
async function askOfHigh(count: number, site: PulledPlan['projects'] = []) {
  const store = new FakeWorkStore(makeKeptLists(USUAL_WORK));
  const items = [
    ...makeHigh(count),
    ...site.map(({ id }) => makeOwnTask({ key: 'SI-1', project: id, priority: 'high' })),
  ];
  const page = await openWorkSettings(store, { on: 'workpriorities', items, projects: [PROJECT, ...site] });
  await page.press('High');
  await page.press('Remove priority');
  return { store, page };
}

void test('#821 AC1: the tasks are shown before anything goes, each with its key, title, project and person', async () => {
  const { store, page } = await askOfHigh(2);
  assert.match(page.words(), /2 tasks in 1 project/u);
  assert.match(page.words(), /AC-1 Step 1Shop · Dana.*AC-2 Step 2Shop · Nobody/u);
  assert.deepEqual(store.asked, []);
});

void test('#821 AC2, AC5: one answer goes to all but the task given its own, and the priority goes in the same step', async () => {
  const { store, page } = await askOfHigh(3);
  const nearest = page.words();
  await page.tick('AC-2 Step 2: Low');
  const counted = page.words();
  await page.press('Move 3 tasks and remove');
  assert.match(nearest, /After it: Normal — 3/u);
  assert.match(counted, /After it: Normal — 2, Low — 1/u);
  const seen = ['AC-1', 'AC-2', 'AC-3'];
  const answers = { to: 'normal', n: 3, each: { 'AC-2': { to: 'low' } }, seen };
  assert.deepEqual(store.asked, [{ action: 'priority.remove', was: HIGH, ...answers }]);
  assert.match(page.words(), /PrioritiesNormalFor a new taskLow/u);
});

void test('#821 AC3: a long list is narrowed by words, and the answer for all goes to the tasks shown alone', async () => {
  const { page } = await askOfHigh(12);
  await page.write('Find by key or title', 'Step 1');
  await page.tick('For all shown (4): High: Low');
  assert.match(page.words(), /Shown: 4 of 4/u);
  assert.match(page.words(), /After it: Normal — 8, Low — 4/u);
});

void test('#821 AC3: a long list is narrowed to one project, and the answer for all goes to its tasks alone', async () => {
  const { page } = await askOfHigh(12, [SITE]);
  await page.tick('Project: Site');
  await page.tick('For all shown (1): High: Low');
  assert.match(page.words(), /Shown: 1 of 1/u);
  assert.match(page.words(), /After it: Normal — 12, Low — 1/u);
});

void test('#821 AC4: each task is offered only what its project works with, and the one for all in the removed one’s place', async () => {
  const someday = makePriority({ id: 'someday', name: 'Someday' });
  const store = new FakeWorkStore(
    makeKeptLists({ ...USUAL_WORK, priorities: [...USUAL_PRIORITIES.priorities, someday] }),
  );
  const projects = [PROJECT, { ...SITE, priorities: makeChoice({ ids: ['high', 'low'], first: 'high' }) }];
  const items = ['shop', 'site'].map((project) => makeOwnTask({ key: `${project}-1`, project, priority: 'high' }));
  const page = await openWorkSettings(store, { on: 'workpriorities', items, projects });
  await page.press('High');
  await page.press('Remove priority');
  const offered = (key: string): string[] => page.boxes().filter((box) => box.startsWith(key));
  assert.deepEqual(
    ['shop', 'site'].map((project) => offered(`${project}-1 Checkout: `).map((box) => box.replace(/^.*: /u, ''))),
    [
      ['Normal*', 'Low', 'Someday'],
      ['Normal*', 'Low'],
    ],
  );
});

void test('#821 AC4: a task whose new type has not its status is offered those the type has, the nearest picked', async () => {
  const shoot = makeWorkType({ id: 'shoot', name: 'Shoot', statuses: ['todo', 'done'] });
  const store = new FakeWorkStore(makeKeptLists({ ...USUAL_WORK, types: [...USUAL_WORK.types, shoot] }));
  const begun = { state: 'progress', status: 'In Progress', cat: 'progress' } as const;
  const items = [makeOwnTask({ type: 'bug', kind: 'bug', ...begun })];
  const page = await openWorkSettings(store, { on: 'worktypes', items });
  await page.press('BugSomething does not work as it should.Task · every status1 task');
  await page.press('Remove type');
  await page.tick('AC-1 Checkout: Shoot');
  assert.match(page.words(), /The type “Shoot” has no status “In Progress”\. The new status:/u);
  const statuses = page.boxes().filter((box) => box.startsWith('AC-1 Checkout: status: '));
  assert.deepEqual(statuses, ['AC-1 Checkout: status: To Do*', 'AC-1 Checkout: status: Done']);
  await page.tick('AC-1 Checkout: status: Done');
  await page.press('Move 1 task and remove');
  const [asked] = store.asked;
  assert.deepEqual(asked && 'each' in asked ? asked.each : null, { 'AC-1': { to: 'shoot', state: 'done' } });
});

void test('#821 AC5: the tasks of a tracker are shown apart with no choice, and what they are read as is said', async () => {
  const pitch = makeWorkStatus({ id: 'pitch', name: 'Pitch', means: 'todo' });
  const store = new FakeWorkStore(makeKeptLists({ ...USUAL_WORK, statuses: [pitch, ...USUAL_WORK.statuses] }));
  const page = await openWorkSettings(store, { items: [makeOwnTask({ state: 'pitch' }), ...plan().items] });
  await page.press('PitchMeans: To do3 tasks');
  await page.press('Remove status');
  assert.match(page.words(), /Kept in Jira: 2 tasks/u);
  assert.match(page.words(), /Tasks from Jira are not moved, and nothing changes in Jira\./u);
  assert.match(page.words(), /Move 1 task and remove/u);
});

void test('#821 AC6: when the tasks changed meanwhile nothing goes, they are read again, and the answers stay', async () => {
  const { store, page } = await askOfHigh(2);
  await page.tick('AC-2 Step 2: Low');
  store.change = () => Promise.reject(new WorkRefusedError('The tasks changed', { kind: 'changed' }));
  await page.press('Move 2 tasks and remove');
  assert.match(
    page.words(),
    /Nothing was removed: tasks changed while the form was open\. Vikha has read them again\./u,
  );
  assert.match(page.words(), /After it: Normal — 1, Low — 1/u);
});

void test('#821 AC7: who sees not every project reads the lists alone and is told who changes them', async () => {
  const store = new FakeWorkStore(makeKeptLists(USUAL_WORK));
  const access = { projects: ['shop'], areas: { settings: 'edit' } } as const;
  const page = await openWorkSettings(store, { on: 'workpriorities', items: makeHigh(1), access });
  const list = page.words();
  await page.press('High');
  assert.match(list, /These lists are changed by whoever can edit the settings and sees every project\./u);
  assert.doesNotMatch(page.words(), /Remove priority|1 task/u);
});
