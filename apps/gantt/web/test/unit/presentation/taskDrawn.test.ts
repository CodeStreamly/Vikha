// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha made, changed and refused in the vendored GanttApp itself over a server in memory: what reaches
 * the server, and what a person then reads on the page.
 *
 * @remarks
 * A form's typing is not tried here: the task the design system makes of a draft is given to the save GanttApp hands the
 * form.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import { USUAL_WORK } from '@vikha/domain';
import type { ItemFormProps } from '../../../../design-system/index.d.ts';
import type { WindowTask } from '../../../src/application/ownTaskChange.ts';
import { OwnTasksKeeper } from '../../../src/application/ownTasks.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { FakeOwnTasks, makeOpenedShop, makeOwnTask } from '../../ownTasks.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { makeSignedInHere } from '../../signingIn.ts';

const design = await openDesignSystem();
const { ItemForm: drawForm } = design;
/** What GanttApp gave the form it drew last. */
let given: ItemFormProps | null = null;
design.ItemForm = (props) => {
  given = props;
  return drawForm(props);
};

/** The shop on this address over a server holding these tasks. */
async function openShop(address: string, items: readonly WindowTask[]) {
  window.location.hash = `#/${address}`;
  given = null;
  const page = await makePressedPage(design);
  stretchBrowser();
  const server = new FakeOwnTasks(items, USUAL_WORK);
  const tasks = new OwnTasksKeeper(server);
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render: page.draw }) } }),
    onItemSave: (next, change) => tasks.save(next, change),
    onRefresh: () => Promise.resolve({ data: prepare(makeOpenedShop([...server.tasks.values()], USUAL_WORK).plan) }),
    hearing: [tasks],
    signedIn: makeSignedInHere(),
  });
  const readAgain = (): Promise<void> =>
    page.settled(() => {
      draw(makeOpenedShop([...server.tasks.values()], USUAL_WORK), {});
      return Promise.resolve();
    });
  await readAgain();
  return { page, server, readAgain };
}

/** Save the form drawn last with this typed in it; resolves with why it was refused, else null. */
async function save(typed: Partial<WindowTask>, action: 'item.create' | 'item.edit'): Promise<unknown> {
  assert.ok(given?.edit, 'the page shows no form to save');
  const { data, itemKey, at, edit } = given;
  const { GanttItems: items, GanttWork: lists } = design;
  const task = typeof itemKey === 'string' ? (data.byKey[itemKey] ?? null) : null;
  const blank = task ?? items.blank(data, at ?? {});
  const work = lists.of(data);
  const draft = { ...blank, kind: lists.kindOf(work, blank).id, state: lists.stateOf(work, blank).id, ...typed };
  const next = items.apply(data, task, draft, { by: 'dev-1', at: '2026-12-03T14:05', comment: null });
  return edit.onSave(next, { action, comment: '', summary: 's' }).then(
    () => null,
    (error: unknown) => error,
  );
}

void test('AC1: a task made in the form stands on the page under the key the server gave it', async () => {
  const { page, server } = await openShop('project?project=shop&item=new:shop', []);
  await page.settled(async () => {
    assert.equal(await save({ title: 'Checkout' }, 'item.create'), null);
  });
  const task = { title: 'Checkout', project: 'shop', kind: 'task', state: 'todo' };
  assert.deepEqual(server.asked, [{ task, comment: null }]);
  await page.press('Cancel');
  await page.press('New task');
  assert.equal(given?.data.byKey['AC-41']?.title, 'Checkout');
  await page.leave();
});

void test('AC3: a task renamed in its form is read back with its new name and its new line of the history', async () => {
  const { page, server } = await openShop('project?project=shop&item=AC-1', [makeOwnTask()]);
  await page.press('Edit');
  await page.settled(async () => {
    assert.equal(await save({ title: 'Paying' }, 'item.edit'), null);
  });
  await page.press('Cancel');
  assert.deepEqual(server.asked, [{ was: { title: 'Checkout' }, task: { title: 'Paying' }, comment: null }]);
  assert.match(page.words(), /PayingTo DoAC-1/u);
  assert.match(page.words(), /History of changes.*Checkout → Paying/u);
  await page.leave();
});

void test('AC6: a change somebody else was before is refused in the form, and the page keeps the task it showed', async () => {
  const { page, server } = await openShop('project?project=shop&item=AC-1', [makeOwnTask()]);
  server.put(makeOwnTask({ title: 'Basket' }));
  await page.press('Edit');
  await page.settled(async () => {
    assert.match(String(await save({ title: 'Paying' }, 'item.edit')), /ConflictError|This task changed/u);
  });
  await page.press('Cancel');
  assert.match(page.words(), /CheckoutTo DoAC-1/u);
  await page.leave();
});

void test('a task of a type and a status somebody removed is drawn by the names it was kept with', async () => {
  const gone = makeOwnTask({ kind: 'gone', kindName: 'Shoot', state: 'gone', statusName: 'Aired', title: 'Teaser' });
  const { page } = await openShop('project?project=shop&item=AC-1', [gone]);
  assert.match(page.words(), /TeaserAiredAC-1 · Shoot/u);
  await page.leave();
});

void test('a milestone changed reads as one in the history, and a sub-task moved as its parent', async () => {
  const line = { by: 'dev-1', at: '2026-12-03T14:05' };
  const epic = { ...line, field: 'epic', from: null, to: 'AC-2' } as const;
  const parent = { ...line, field: 'parent', from: 'AC-3', to: 'AC-4' } as const;
  const { page } = await openShop('project?project=shop&item=AC-1', [makeOwnTask({ history: [epic, parent] })]);
  assert.match(page.words(), /Milestone — → AC-2/u);
  assert.match(page.words(), /Parent AC-3 → AC-4/u);
  await page.leave();
});

/** Where a task's form stands: a page of its own, and a window over the project. */
const FORMS = ['project?project=shop&item=AC-1&page=1', 'project?project=shop&item=AC-1'];

for (const address of FORMS) {
  void test(`AC6: a colleague’s change under the form at ${address} is not undone by its save`, async () => {
    const { page, server, readAgain } = await openShop(address, [makeOwnTask({ due: '2026-12-10' })]);
    await page.press('Edit');
    server.colleague('AC-1', { due: '2026-12-20', assignee: 'dev-1' });
    await readAgain();
    await page.settled(async () => {
      assert.equal(await save({ title: 'Paying' }, 'item.edit'), null);
    });
    const { title, due, assignee } = server.tasks.get('AC-1') ?? {};
    assert.deepEqual([title, due, assignee], ['Paying', '2026-12-20', 'dev-1']);
    await page.leave();
  });
}

void test('AC6: a colleague’s change Refresh brings under an open form is not undone by its save', async () => {
  const { page, server } = await openShop(FORMS[1] ?? '', [makeOwnTask({ due: '2026-12-10' })]);
  await page.press('Edit');
  server.colleague('AC-1', { due: '2026-12-20' });
  await page.press('Refresh · tasks 19:40 · payments 19:41');
  await page.settled(async () => {
    assert.equal(await save({ title: 'Paying' }, 'item.edit'), null);
  });
  assert.deepEqual(server.asked, [{ was: { title: 'Checkout' }, task: { title: 'Paying' }, comment: null }]);
  await page.leave();
});
