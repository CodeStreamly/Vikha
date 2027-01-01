// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The company's priorities in the vendored GanttApp itself over a server in memory: changed in the workspace's settings,
 * and offered and marked on the tasks of a project that works with some of them.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_PRIORITIES, USUAL_WORK, type PriorityAsked, type WorkAsked } from '@vikha/domain';
import { makeChoice } from '@vikha/domain/testing';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { drawListsOpen } from '../../choosing.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { makeOpenedShop, makeOwnTask, PROJECT } from '../../ownTasks.ts';
import { makeSignedInHere } from '../../signingIn.ts';
import { FakeWorkStore, makeKeptLists } from '../../workLists.ts';
import { openWorkSettings } from '../../workSettings.ts';

const design = await openDesignSystem();
drawListsOpen(design);

const ON = { on: 'workpriorities', items: [] };

/** The server with the lists a workspace starts with, and the settings open on its priorities. */
async function openPriorities(over: Parameters<typeof makeKeptLists>[0] = {}) {
  const store = new FakeWorkStore(makeKeptLists({ ...USUAL_WORK, ...over }));
  return { store, page: await openWorkSettings(store, ON) };
}

/** What each change asked of the server was. */
const acts = (asked: readonly (WorkAsked | PriorityAsked)[]): string[] => asked.map(({ action }) => action);

/** The screen with the shop's tasks, one of each starting priority; the shop works with two of them, in words of its own. */
function drawShop(screen: string): ReturnType<typeof makeDrawnWindow> {
  const drawn = makeDrawnWindow(design, screen);
  const draw = mountPage({
    ...makePageDeps(drawn.window),
    onItemSave: () => Promise.reject(new Error('unused')),
    signedIn: makeSignedInHere(),
  });
  const items = USUAL_PRIORITIES.priorities.map(({ id }) => makeOwnTask({ key: `AC-${id}`, title: id, priority: id }));
  const priorities = makeChoice({ ids: ['high', 'normal'], first: 'normal', notes: { high: 'The shop is down' } });
  draw(makeOpenedShop(items, makeKeptLists(USUAL_WORK), [{ ...PROJECT, priorities }]), {});
  return drawn;
}

void test('#808 AC1: a priority is added with its colour and when to choose it, renamed, moved up, and given to new tasks', async () => {
  const { store, page } = await openPriorities();
  await page.press('New priority');
  await page.write('Name', 'Critical');
  await page.tick('Colour: Red');
  await page.write('When to choose it · optional', 'The shop cannot sell');
  await page.press('Add');
  await page.press('Move up: Critical');
  await page.press('CriticalThe shop cannot sell');
  await page.write('Name', 'Urgent');
  await page.tick('A new task gets it');
  await page.press('Save');
  const urgent = { id: 'server-1', name: 'Urgent', color: 'red', note: 'The shop cannot sell' };
  const [high, normal, low] = USUAL_PRIORITIES.priorities;
  assert.deepEqual(acts(store.asked), ['priority.add', 'priority.move', 'priority.edit']);
  assert.deepEqual([store.lists.priorities, store.lists.priority], [[high, normal, urgent, low], 'server-1']);
  assert.match(page.words(), /HighNormalUrgentThe shop cannot sellFor a new taskLow/u);
});

void test('#808 AC1: a workspace that changed nothing has High, Normal and Low, and a new task is Normal', async () => {
  const { page } = await openPriorities();
  assert.match(page.words(), /PrioritiesHighNormalFor a new taskLowNew priority/u);
});

void test('#808 AC1: the one a new task gets, renamed in its form, leaves the one a colleague chose meanwhile', async () => {
  const { store, page } = await openPriorities();
  await page.press('NormalFor a new task');
  await page.write('Name', 'Usual');
  store.lists = { ...store.lists, priority: 'low' };
  await page.press('Save');
  assert.match(page.words(), /HighUsualLowFor a new task/u);
});

void test('#808 AC3: a task’s form offers only what its project works with, each with the project’s words of when', () => {
  const offers = drawShop('project?project=shop&item=new:shop').offers();
  const priorities = offers.filter((offer) => offer.startsWith('Priority: '));
  assert.deepEqual(priorities, ['Priority: HighThe shop is down', 'Priority: Normal']);
});

void test('#808 AC3: a card says any priority but the one a new task of its project gets', () => {
  const marks = drawShop('tasks').labels();
  assert.deepEqual(
    marks.filter((label) => label.startsWith('Priority: ')),
    ['Priority: high', 'Priority: low'],
  );
});

void test('#808 AC5: a name that is empty or taken is refused in the form, which says why, and nothing is sent', async () => {
  const { store, page } = await openPriorities();
  await page.press('New priority');
  await page.press('Add');
  const empty = page.words();
  await page.write('Name', 'HIGH');
  await page.press('Add');
  assert.match(empty, /Enter a name/u);
  assert.match(page.words(), /This name is taken/u);
  assert.deepEqual(store.asked, []);
});

void test('#808 AC5: the only priority left offers no removal and says why', async () => {
  const [high] = USUAL_PRIORITIES.priorities;
  assert.ok(high !== undefined);
  const { page } = await openPriorities({ priorities: [high], priority: 'high' });
  await page.press('HighFor a new task');
  assert.match(page.words(), /This is the only priority\. To remove it, add another one first\./u);
  assert.doesNotMatch(page.words(), /Remove priority/u);
});

void test('#808 AC7: one who may not change the settings reads the priorities and is told who changes them', async () => {
  const store = new FakeWorkStore(makeKeptLists(USUAL_WORK));
  const page = await openWorkSettings(store, { ...ON, access: { areas: { settings: 'view' } } });
  assert.match(page.words(), /LowChanged by those who may edit the workspace's settings\./u);
  assert.doesNotMatch(page.words(), /New priority/u);
});
