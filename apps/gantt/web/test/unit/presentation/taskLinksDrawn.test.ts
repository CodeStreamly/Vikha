// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of a task in the vendored GanttApp itself over a server in memory: what its window shows of them, what
 * taking one away and putting it back asks the server for, and what the save of a form brings into the plan.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openWithForm } from '../../drawnForm.ts';
import { openDrawnShop } from '../../drawnShop.ts';
import { makeOwnTask } from '../../ownTasks.ts';

const { design, form } = await openWithForm();

/** «Checkout begins after the end of Refunds». */
const WAITS = { kind: 'startAfterEnd', from: 'AC-1', to: 'AC-4' };

/** The window of Checkout, which waits for Refunds when it is said so. */
async function openWindow(isLinked: boolean): ReturnType<typeof openDrawnShop> {
  const tasks = [makeOwnTask(), makeOwnTask({ key: 'AC-4', title: 'Refunds' })];
  const shop = await openDrawnShop(design, 'project?project=shop&item=AC-1', tasks);
  if (isLinked) shop.server.links.make(WAITS);
  await shop.readAgain();
  return shop;
}

void test('a link is taken away and put back in the task’s window, and its history says both', async () => {
  const { page, server } = await openWindow(true);
  await page.press('Remove the link');
  assert.deepEqual(server.asked, [{ action: 'link.remove', comment: null }]);
  assert.doesNotMatch(page.words(), /Remove the link/u);
  await page.press('Put back');
  assert.deepEqual(server.asked.slice(1), [{ action: 'link.restore', comment: null }]);
  assert.match(page.words(), /Link removed.*Remove the link|Remove the link.*Link removed/su);
  await page.leave();
});

void test('a link taken away meanwhile by somebody else is said to be there no more', async () => {
  const { page, server } = await openWindow(true);
  server.changeLink = () => Promise.reject(Object.assign(new Error('Raw words'), { kind: 'gone' }));
  await page.press('Remove the link');
  assert.match(page.words(), /This task or link is no longer there\./u);
  assert.doesNotMatch(page.words(), /Raw words/u);
  await page.leave();
});

void test('a link saved with the form stands in the plan with both tasks’ new lines of the history', async () => {
  const { page } = await openWindow(false);
  await page.press('Edit');
  const links = { add: [{ ...WAITS, from: 'self' }], remove: [] };
  await page.settled(async () => {
    const task = form.given?.data.byKey['AC-1'];
    assert.ok(task !== undefined && form.given?.edit);
    await form.given.edit.onSave(task, { action: 'item.edit', comment: '', summary: 's', links });
  });
  await page.press('Cancel');
  await page.press('Edit');
  const { links: kept = [], byKey = {} } = form.given?.data ?? {};
  assert.deepEqual([kept.map(({ id }) => id), byKey['AC-4']?.history.length], [['link-1'], 1]);
  await page.leave();
});
