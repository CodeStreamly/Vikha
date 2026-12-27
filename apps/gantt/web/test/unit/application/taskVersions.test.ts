// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A form of a task kept in Vikha left open while a colleague changes the task: only what the person changed is sent,
 * with what the form was opened on, however the page heard of the colleague's change.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import { ConflictError } from '../../../src/application/ports.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makeOpenedShop, makeOwnTask } from '../../ownTasks.ts';
import { MOVED_TWICE, PLAN_HEARD, RENAMED, ShopPage } from '../../shopPage.ts';

const design = await openDesignSystem();

/** A colleague's change of two fields. */
const COLLEAGUE = { due: '2026-12-20', assignee: 'dev-1' } as const;

/** The shop open with «Checkout», due on the tenth. */
function openShop(over: Parameters<typeof makeOwnTask>[0] = {}): ShopPage {
  return new ShopPage(design, { items: [makeOwnTask({ due: '2026-12-10', ...over })], work: USUAL_WORK });
}

/** The due day and the assignee the server has. */
function heldBy(page: ShopPage): unknown[] {
  const task = page.server.tasks.get('AC-1');
  return [task?.due, task?.assignee];
}

/** How the page may hear of a colleague's change while a form is open. */
const HEARINGS: typeof PLAN_HEARD = [...PLAN_HEARD, ['the answer to a comment', (page) => page.say('AC-1', 'Paid?')]];

for (const [how, hear] of HEARINGS) {
  void test(`AC6: a change heard by ${how} while the form is open is not undone by its save`, async () => {
    const page = openShop();
    const form = page.open('AC-1');
    page.server.colleague('AC-1', COLLEAGUE);
    await hear(page);
    await page.edit('AC-1', { title: 'Pay' }, form);
    assert.deepEqual([page.server.asked.at(-1), heldBy(page)], [RENAMED, ['2026-12-20', 'dev-1']]);
  });
}

void test('AC6: the same field changed under the form is refused, though the page has heard of it', async () => {
  const page = openShop();
  const form = page.open('AC-1');
  page.server.colleague('AC-1', COLLEAGUE);
  page.readAgain();
  await assert.rejects(page.edit('AC-1', { due: '2026-12-15' }, form), ConflictError);
  assert.deepEqual(heldBy(page), ['2026-12-20', 'dev-1']);
});

void test('AC6: an answer to a comment still on its way when the form is saved does not undo what it brings', async () => {
  const page = openShop();
  const form = page.open('AC-1');
  page.server.colleague('AC-1', COLLEAGUE);
  await Promise.all([page.say('AC-1', 'Paid?'), page.edit('AC-1', { title: 'Pay' }, form)]);
  assert.deepEqual([page.server.asked.at(-1), heldBy(page)], [RENAMED, ['2026-12-20', 'dev-1']]);
});

void test('AC6: a card moved from the plan drawn before a newer one was heard moves alone', async () => {
  const page = openShop();
  page.server.colleague('AC-1', COLLEAGUE);
  page.hear();
  await page.move('AC-1', 'progress');
  assert.deepEqual(page.server.asked, [{ was: { state: 'todo' }, task: { state: 'progress' }, comment: null }]);
  assert.deepEqual(heldBy(page), ['2026-12-20', 'dev-1']);
});

void test('AC6: a save refused after a newer plan was heard leaves the newer task for the next form', async () => {
  const page = openShop();
  const form = page.open('AC-1');
  page.server.colleague('AC-1', COLLEAGUE);
  const refused = assert.rejects(page.edit('AC-1', { due: '2026-12-15' }, form), ConflictError);
  page.readAgain();
  await refused;
  await page.edit('AC-1', { title: 'Pay' });
  assert.deepEqual([page.server.asked.at(-1), heldBy(page)], [RENAMED, ['2026-12-20', 'dev-1']]);
});

void test('AC6: the task a refusal brings is what the next change of it is compared with', async () => {
  const page = openShop();
  const form = page.open('AC-1');
  page.server.colleague('AC-1', COLLEAGUE);
  await assert.rejects(page.edit('AC-1', { due: '2026-12-15' }, form), ConflictError);
  page.draw();
  await page.edit('AC-1', { due: '2026-12-15' });
  const asked = { was: { due: '2026-12-20' }, task: { due: '2026-12-15' }, comment: null };
  assert.deepEqual(page.server.asked.at(-1), asked);
});

void test('AC3: a line of the history the server wrote otherwise is still told as the version it is', async () => {
  const renamed = { field: 'title', from: 'Cart', to: 'Checkout' } as const;
  const line = { ...renamed, by: 'dev-2', at: '2026-12-02T10:00' };
  const page = openShop({ history: [line] });
  const form = page.open('AC-1');
  page.readAgain();
  page.keeper.show(makeOpenedShop([makeOwnTask({ due: '2026-12-10', history: [{ ...line }] })], USUAL_WORK));
  await page.edit('AC-1', { title: 'Pay' }, form);
  assert.deepEqual(page.server.asked, [RENAMED]);
});

void test('AC3: a card moved again while a plan from before its first move is heard goes on from that move', async () => {
  const page = openShop();
  const first = page.move('AC-1', 'progress');
  page.hear();
  await Promise.all([first, page.move('AC-1', 'done')]);
  assert.deepEqual(page.server.asked, MOVED_TWICE);
});

void test('AC6: of two versions with one history the newest is what a change is compared with', async () => {
  const page = openShop();
  const first = page.move('AC-1', 'progress');
  page.server.put(makeOwnTask({ due: '2026-12-10', state: 'todo', assignee: 'dev-1' }));
  page.hear();
  page.draw();
  await Promise.all([first, page.edit('AC-1', { assignee: null })]);
  assert.deepEqual(page.server.asked.at(-1), { was: { assignee: 'dev-1' }, task: { assignee: null }, comment: null });
});

/** The save of a form opened before a colleague's changes, this many, each heard by the page five times. */
function savedAfter(changes: number): Promise<unknown> {
  const page = openShop();
  const form = page.open('AC-1');
  for (let change = 1; change <= changes; change += 1) {
    page.server.colleague('AC-1', { due: `2027-01-${String(change).padStart(2, '0')}` });
    for (let time = 0; time < 5; time += 1) page.hear();
  }
  return page.edit('AC-1', { title: 'Pay' }, form);
}

void test('AC6: a form is saved over nineteen newer versions, and after twenty is refused and not guessed', async () => {
  await savedAfter(19);
  await assert.rejects(savedAfter(20), /The task changed since this page read it/u);
});
