// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types changed in the workspace's settings, in the vendored GanttApp itself over a server in memory:
 * what reaches the server, what the page then shows, and what a person reads when it is refused.
 *
 * @remarks
 * The workspace is Lumen Works, which kept none of the statuses a workspace starts with. A form's typing is
 * not tried here: a draft is given to the save GanttApp hands the form.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryCalled, makeLumenWork, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import { FakeWorkStore } from '../../workLists.ts';
import { openWorkSettings } from '../../workSettings.ts';

/** What a person reads when somebody changed the entry while its form was open. */
const CHANGED = /someone else changed the record while the form was open/u;

void test('AC1: a status added is renamed, then removed, by the id the server gave it, with no reload between', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = await openWorkSettings(store);
  const refusals = [await page.save('statuses', { id: null, name: 'Testing', means: 'review' })];
  const row = entryCalled(page.shown(), 'statuses', 'Testing');
  refusals.push(await page.save('statuses', { ...row, name: 'Parked' }), await page.remove('statuses', 'Parked'));
  const [added, parked] = [makeWorkStatus({ id: 'server-1' }), makeWorkStatus({ id: 'server-1', name: 'Parked' })];
  assert.deepEqual(refusals, [null, null, null]);
  assert.deepEqual(store.asked, [
    { action: 'work.add', list: 'statuses', entry: { name: 'Testing', means: 'review' } },
    { action: 'work.edit', list: 'statuses', was: added, entry: { name: 'Parked', means: 'review' } },
    { action: 'work.remove', list: 'statuses', was: parked, to: null },
  ]);
  assert.deepEqual([store.lists, page.shown()], [makeLumenWork(), { ...makeLumenWork(), fields: [] }]);
});

void test('AC2: a type added through a status added a moment ago names it as the server does, and is changed after', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = await openWorkSettings(store, { on: 'worktypes' });
  await page.save('statuses', { id: null, name: 'Testing', means: 'review' });
  const testing = entryCalled(page.shown(), 'statuses', 'Testing').id;
  const refusals = [
    await page.save('types', { id: null, name: 'Edit', level: 'task', statuses: ['ideas', testing, 'aired'] }),
    await page.save('types', { ...entryCalled(page.shown(), 'types', 'Edit'), statuses: ['ideas', 'aired'] }),
  ];
  const entry = { name: 'Edit', level: 'task', statuses: ['ideas', 'server-1', 'aired'] } as const;
  assert.deepEqual(refusals, [null, null]);
  assert.deepEqual(store.asked.slice(1), [
    { action: 'work.add', list: 'types', entry },
    {
      action: 'work.edit',
      list: 'types',
      was: { ...entry, id: 'server-2' },
      entry: { name: 'Edit', statuses: ['ideas', 'aired'] },
    },
  ]);
});

void test('AC3: a renamed status and a renamed type keep their ids, and the page shows the names at once', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = await openWorkSettings(store);
  await page.save('statuses', makeWorkStatus({ id: 'cut', name: 'Montage', means: 'progress' }));
  await page.save('types', makeWorkType({ id: 'shoot', name: 'Filming' }));
  assert.deepEqual(
    [entryCalled(store.lists, 'statuses', 'cut').name, entryCalled(store.lists, 'types', 'shoot').name],
    ['Montage', 'Filming'],
  );
  assert.match(page.words(), /Montage/u);
});

void test('AC4: a removed status with tasks is asked where they go, and the server is told the one chosen', async () => {
  const lists = makeLumenWork();
  const store = new FakeWorkStore({
    ...lists,
    statuses: [makeWorkStatus({ id: 'pitch', name: 'Pitch', means: 'todo' }), ...lists.statuses],
  });
  const page = await openWorkSettings(store);
  await page.press('PitchMeans: To do2 tasks');
  await page.press('Remove status');
  const question = /Where to move 2 tasks/u.exec(page.words())?.[0];
  await page.press('Remove status');
  assert.deepEqual([question, store.lists], ['Where to move 2 tasks', lists]);
  assert.deepEqual(store.asked, [
    {
      action: 'work.remove',
      list: 'statuses',
      was: makeWorkStatus({ id: 'pitch', name: 'Pitch', means: 'todo' }),
      to: 'ideas',
    },
  ]);
});

void test('AC5: the last status to finish in offers no removal and says why', async () => {
  const page = await openWorkSettings(new FakeWorkStore(makeLumenWork()));
  await page.press('AiredMeans: Done0 tasks');
  assert.match(page.words(), /This status cannot be removed: without it a task could not start or finish/u);
  assert.doesNotMatch(page.words(), /Remove status/u);
});

void test('AC5: the last type of a level offers no removal and says why', async () => {
  const page = await openWorkSettings(new FakeWorkStore(makeLumenWork()), { on: 'worktypes' });
  await page.press('Milestone epicOver tasks · every status0 tasks');
  assert.match(page.words(), /This type cannot be removed: it is the only one of its level/u);
  assert.doesNotMatch(page.words(), /Remove type/u);
});

void test('AC5: a status somebody renamed meanwhile is not removed, the lists are shown as they are, and the form says so', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = await openWorkSettings(store);
  await page.press('In the cutMeans: In progress0 tasks');
  store.lists = {
    ...store.lists,
    statuses: store.lists.statuses.map((one) => (one.id === 'cut' ? { ...one, name: 'Montage' } : one)),
  };
  await page.press('Remove status');
  await page.press('Remove status');
  assert.match(page.words(), CHANGED);
  assert.deepEqual(
    [entryCalled(page.shown(), 'statuses', 'cut').name, entryCalled(store.lists, 'statuses', 'cut').name],
    ['Montage', 'Montage'],
  );
});

void test('AC7: one who may not change the settings sees the lists and no way to change them', async () => {
  const page = await openWorkSettings(new FakeWorkStore(makeLumenWork()), { canEdit: false });
  assert.match(page.words(), /In the cut.*Changed by those who may edit the workspace's settings/u);
  assert.doesNotMatch(page.words(), /New status/u);
  await assert.rejects(page.save('statuses', makeWorkStatus()), /the part only reads/u);
});

void test('a field of the workspace’s own is refused with its reason, and nothing is sent', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = await openWorkSettings(store, { on: 'workfields' });
  const why = await page.save('fields', { id: null, name: 'Client', kind: 'text', types: null });
  assert.deepEqual([String(why), store.asked], ['Error: Fields of your own are not kept in Vikha yet', []]);
});

void test('the last status to finish in given another meaning is refused with the server’s reason, and stays', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = await openWorkSettings(store);
  const why = await page.save('statuses', makeWorkStatus({ id: 'aired', name: 'Aired', means: 'review' }));
  assert.deepEqual([String(why), store.lists], ['WorkRefusedError: It is the last one', makeLumenWork()]);
});
