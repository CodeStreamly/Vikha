// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of a task kept in Vikha that is not kept, and saves made close together: nothing somebody else did is undone,
 * nothing a person said is lost without a word.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import { prepare } from '../../../src/domain/plan.ts';
import type { WindowTask, WindowTaskChange } from '../../../src/application/ownTaskChange.ts';
import { OwnTasksKeeper } from '../../../src/application/ownTasks.ts';
import { ConflictError } from '../../../src/application/ports.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { FakeOwnTasks, makeOpenedShop, makeOwnTask } from '../../ownTasks.ts';
import { MOVED_TWICE, RENAMED, ShopPage } from '../../shopPage.ts';

const design = await openDesignSystem();

/** Who saves, and in words what. */
const EDIT = { action: 'item.edit', by: 'dev-1', comment: '', summary: 's' } as const;

/** The shop open with «Checkout»; its server refuses the first `refusals` changes. */
function openShop(refusals = 0): ShopPage {
  let left = refusals;
  return new ShopPage(design, {
    items: [makeOwnTask()],
    work: USUAL_WORK,
    store: (server) => ({
      newId: () => server.newId(),
      add: (asked) => server.add(asked),
      comment: (key, asked) => server.comment(key, asked),
      change: (key, asked) => {
        left -= 1;
        return left < 0 ? server.change(key, asked) : Promise.reject(new Error('No answer'));
      },
    }),
  });
}

/** What becomes of saves made together: null for one kept, else why it was not. */
function outcomes(...saves: Promise<unknown>[]): Promise<(string | null)[]> {
  const outcome = (save: Promise<unknown>): Promise<string | null> =>
    save.then(
      () => null,
      (error: unknown) => String(error),
    );
  return Promise.all(saves.map(outcome));
}

void test('AC6: a field somebody else changed while the form was open refuses it every time, and is never undone', async () => {
  const page = openShop();
  const form = page.open('AC-1');
  page.server.colleague('AC-1', { title: 'Paying' });
  await assert.rejects(page.edit('AC-1', { title: 'Pay' }, form), ConflictError);
  await assert.rejects(page.edit('AC-1', { title: 'Pay' }, form), ConflictError);
  assert.equal(page.server.tasks.get('AC-1')?.title, 'Paying');
  page.readAgain();
  await page.edit('AC-1', { title: 'Pay' });
  assert.equal(page.server.tasks.get('AC-1')?.title, 'Pay');
});

void test('AC3: another field somebody else changed is not sent back as it was', async () => {
  const page = openShop();
  page.server.colleague('AC-1', { title: 'Paying' });
  const kept = await page.edit('AC-1', { due: '2026-12-11' });
  assert.deepEqual([kept.title, kept.due, page.task('AC-1').title], ['Paying', '2026-12-11', 'Paying']);
  await page.edit('AC-1', { due: null });
  assert.deepEqual(page.server.asked[1], { was: { due: '2026-12-11' }, task: { due: null }, comment: null });
});

void test('AC3: a card moved twice in a row goes from each place to the next, one after another', async () => {
  const page = openShop();
  assert.deepEqual(await outcomes(page.move('AC-1', 'progress'), page.move('AC-1', 'done')), [null, null]);
  assert.deepEqual(page.server.asked, MOVED_TWICE);
  assert.equal(page.task('AC-1').state, 'done');
});

void test('AC6: a move refused leaves the next one, made over it, going from where the server has the task', async () => {
  const page = openShop(1);
  const ended = await outcomes(page.move('AC-1', 'progress'), page.move('AC-1', 'done'));
  assert.deepEqual(ended, ['Error: No answer', null]);
  assert.deepEqual(page.server.asked, [{ was: { state: 'todo' }, task: { state: 'done' }, comment: null }]);
});

void test('AC6: after two moves refused in a row the next goes from where the server has the task', async () => {
  const page = openShop(2);
  await outcomes(page.move('AC-1', 'progress'), page.move('AC-1', 'review'));
  await page.move('AC-1', 'done');
  assert.deepEqual(page.server.asked, [{ was: { state: 'todo' }, task: { state: 'done' }, comment: null }]);
});

void test('AC6: a change made over two refused ones goes from where the server has the task', async () => {
  const page = openShop(2);
  const ended = await outcomes(page.move('AC-1', 'progress'), page.move('AC-1', 'review'), page.move('AC-1', 'done'));
  assert.deepEqual(ended, ['Error: No answer', 'Error: No answer', null]);
  assert.deepEqual(page.server.asked, [{ was: { state: 'todo' }, task: { state: 'done' }, comment: null }]);
});

void test('AC6: a field that was refused is not sent with the next change of another', async () => {
  const page = openShop(1);
  const ended = await outcomes(page.move('AC-1', 'progress'), page.edit('AC-1', { due: '2026-12-11' }));
  assert.deepEqual(ended, ['Error: No answer', null]);
  assert.deepEqual(page.server.asked, [{ was: { due: null }, task: { due: '2026-12-11' }, comment: null }]);
});

void test('AC3: what the server makes itself is no change: the task comes back as it was', async () => {
  const page = openShop();
  const kept = await page.keeper.save(makeOwnTask({ closed: '2026-12-03' }), EDIT);
  assert.deepEqual([page.server.asked, kept], [[], makeOwnTask()]);
});

void test('AC6: a save refused is made again from the same form', async () => {
  const page = openShop(1);
  await assert.rejects(page.edit('AC-1', { title: 'Pay' }), /^Error: No answer$/u);
  await page.edit('AC-1', { title: 'Pay' });
  assert.deepEqual(page.server.asked, [RENAMED]);
});

/** The change that puts a line of the history back. */
const RESTORE = { action: 'item.restore' } as const;

/** What a person reads who puts back a line that the form of the task does not hold. */
const NOT_HERE = 'This line cannot be put back here: ask your agent to put it back';

/** What GanttApp may save that is not kept, and what the person reads. */
const UNKEPT: readonly [string, Partial<WindowTask>, Partial<WindowTaskChange>, string][] = [
  ['a field of the workspace’s own', { values: { size: 'L' } }, {}, 'Fields of your own are not kept in Vikha yet'],
  ['a request', { request: 'CR-1' }, {}, 'The request a task was made from is not kept in Vikha yet'],
  ['a status put back by its word', { status: 'Done' }, RESTORE, 'Choose the status in the task itself'],
  ['a type put back by its word', { type: 'bug' }, RESTORE, 'Choose the type in the task itself'],
  ['a day of the work put back, which the form has no field for', { closed: '2026-12-03' }, RESTORE, NOT_HERE],
  ['a line put back that changes nothing, whatever the reason', {}, { ...RESTORE, comment: 'agreed' }, NOT_HERE],
  ['a reason with no change', {}, { comment: 'agreed' }, 'Nothing in the task changed: write this as a comment on it'],
];

for (const [name, over, change, reason] of UNKEPT) {
  void test(`AC6: ${name} is refused with why, and the server is asked nothing`, async () => {
    const page = openShop();
    const saving = page.keeper.save({ ...page.task('AC-1'), ...over }, { ...EDIT, ...change });
    await assert.rejects(saving, { message: reason });
    assert.deepEqual(page.server.asked, []);
  });
}

void test('AC5: a status and a type put back with the entries of the lists they name are saved', async () => {
  const page = openShop();
  await page.keeper.save({ ...page.task('AC-1'), status: 'Done', state: 'done' }, { ...EDIT, ...RESTORE });
  await page.keeper.save({ ...page.task('AC-1'), type: 'bug', kind: 'bug' }, { ...EDIT, ...RESTORE });
  assert.deepEqual(page.server.asked, [
    { was: { state: 'todo' }, task: { state: 'done' }, comment: null },
    { was: { kind: 'task' }, task: { kind: 'bug' }, comment: null },
  ]);
});

void test('AC6: a new task with a field of the workspace’s own is refused too', async () => {
  const page = openShop();
  const saving = page.keeper.save(makeOwnTask({ key: 'AC-2', values: { size: 'L' } }), {
    ...EDIT,
    action: 'item.create',
  });
  await assert.rejects(saving, /Fields of your own are not kept/u);
});

void test('AC3: a field of the workspace’s own that was there already holds no change back', async () => {
  const page = openShop();
  page.server.put(makeOwnTask({ values: { size: 'L' }, request: 'CR-1' }));
  page.readAgain();
  assert.equal((await page.edit('AC-1', { title: 'Pay' })).title, 'Pay');
});

void test('AC6: a task the page does not hold is not changed, and a comment with no words is not sent', async () => {
  const page = openShop();
  await assert.rejects(page.keeper.save(makeOwnTask({ key: 'AC-9' }), EDIT), ConflictError);
  const wordless = page.keeper.save(makeOwnTask(), { ...EDIT, action: 'item.comment' });
  await assert.rejects(wordless, /^Error: The comment has no words$/u);
  assert.deepEqual(page.server.asked, []);
});

void test('AC1: a new task whose guessed key another task has leaves that one as it was', async () => {
  const page = openShop();
  await page.keeper.save(makeOwnTask({ title: 'Refunds' }), { ...EDIT, action: 'item.create' });
  await page.keeper.save({ ...makeOwnTask(), due: '2026-12-11' }, EDIT);
  assert.deepEqual(page.server.asked[1], { was: { due: null }, task: { due: '2026-12-11' }, comment: null });
});

void test('AC3: a change is made over the plan refreshed to; one with no plan leaves the tasks held', async () => {
  const [before, after] = [makeOwnTask(), makeOwnTask({ title: 'Paying' })];
  const server = new FakeOwnTasks([after], USUAL_WORK);
  const keeper = new OwnTasksKeeper(server);
  keeper.show(makeOpenedShop([before], USUAL_WORK));
  const refreshed = { data: prepare(makeOpenedShop([after], USUAL_WORK).plan) };
  assert.equal(await keeper.refreshed(Promise.resolve(refreshed)), refreshed);
  keeper.show('loading');
  keeper.show({ plan: null, strip: '', state: 'error', code: null });
  await keeper.save({ ...after, due: '2026-12-11' }, EDIT);
  assert.deepEqual(server.asked, [{ was: { due: null }, task: { due: '2026-12-11' }, comment: null }]);
});

/** The saves GanttApp makes with no line of the history of its own, and the due day each asks for. */
const LINELESS: readonly [string, Partial<WindowTaskChange>, string][] = [
  ['an agent’s change put back', RESTORE, '2026-12-10'],
  ['a slip made from «What if it slips»', { comment: 'AC-1 slips' }, '2026-12-24'],
];

for (const [name, change, due] of LINELESS) {
  void test(`AC6: ${name}, refused once, is sent when it is pressed again`, async () => {
    const page = openShop(1);
    page.server.colleague('AC-1', { due: '2026-12-20' });
    page.readAgain();
    const press = (): Promise<unknown> => page.keeper.save({ ...page.task('AC-1'), due }, { ...EDIT, ...change });
    await assert.rejects(press(), /No answer/u);
    await press();
    assert.equal(page.server.tasks.get('AC-1')?.due, due);
  });
}

void test('AC3: a status given another meaning in the settings holds no change of another field back', async () => {
  const page = openShop();
  const form = page.open('AC-1');
  page.server.put(makeOwnTask({ status: 'In Review', type: 'bug' }));
  page.readAgain();
  await page.edit('AC-1', { title: 'Pay' }, form);
  assert.deepEqual(page.server.asked, [RENAMED]);
});

void test('a task moved to another project is refused as not there yet, with nothing asked of the server and nothing kept on the page', async () => {
  const [page, shown] = [openShop(), makeOwnTask()];
  const move = { action: 'item.move', by: 'dev-1', summary: 's', comment: '' } as const;
  const refused = { kind: 'soon', message: 'Vikha cannot move a task to another project yet' };
  await assert.rejects(page.keeper.save({ ...shown, project: 'app' }, move), refused);
  await assert.rejects(page.keeper.save({ ...shown, key: 'AC-9' }, move), refused);
  assert.deepEqual([page.server.asked, page.task('AC-1').project], [[], 'shop']);
  await page.edit('AC-1', { title: 'Pay' });
  assert.deepEqual(page.server.asked, [RENAMED]);
});
