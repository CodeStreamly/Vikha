// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of a task kept in Vikha whose answer is lost or never comes: a new task is not made twice, and no other task
 * waits for it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import { openedAgain } from '../../../src/application/loadPlan.ts';
import { LostAnswerError } from '../../../src/application/taskRefusals.ts';
import { openDesignSystem } from '../../designSystem.ts';
import type { FakeOwnTasks } from '../../fakeOwnTasks.ts';
import { makeOpenedShop, makeOwnTask } from '../../ownTasks.ts';
import { PLAN_HEARD, ShopPage } from '../../shopPage.ts';

const design = await openDesignSystem();

/** The shop open; what each making leaves at the server is answered by `answers`, one each, then as it is. */
function openLossy(...answers: Error[]): ShopPage {
  const left = [...answers];
  return new ShopPage(design, {
    items: [],
    work: USUAL_WORK,
    store: (server) => ({
      add: async (asked) => {
        const made = await server.add(asked);
        const lost = left.shift();
        if (lost !== undefined) throw lost;
        return made;
      },
    }),
  });
}

/** «Create» pressed on a task of this name. */
function press(page: ShopPage, title: string): Promise<unknown> {
  return page.make({ project: 'shop' }, { title }).then(
    ({ key }) => key,
    (error: unknown) => String(error),
  );
}

void test('AC1: «Create» pressed again after its answer was lost brings the task made, and makes no second', async () => {
  const page = openLossy(new LostAnswerError('no answer'), new LostAnswerError('HTTP 502'));
  const said = [await press(page, 'Pay'), await press(page, 'Pay'), await press(page, 'Pay')];
  assert.deepEqual(said, ['LostAnswerError: no answer', 'LostAnswerError: HTTP 502', 'AC-41']);
  assert.deepEqual([page.server.ids, [...page.server.tasks.keys()]], [['id-1', 'id-1', 'id-1'], ['AC-41']]);
});

void test('AC1: another task, or the same again once it was answered, is a task of its own', async () => {
  const page = openLossy(new LostAnswerError('no answer'));
  await press(page, 'Pay');
  await press(page, 'Sale');
  await press(page, 'Pay');
  await press(page, 'Pay');
  assert.deepEqual(page.server.ids, ['id-1', 'id-2', 'id-1', 'id-4']);
});

void test('AC6: a task refused is asked for anew, as nothing was made of it', async () => {
  const page = openLossy(new Error('Not in the plan'));
  await press(page, 'Pay');
  await press(page, 'Pay');
  assert.deepEqual(page.server.ids, ['id-1', 'id-2']);
});

for (const [how, see] of PLAN_HEARD) {
  void test(`AC1: a task made in the same words after ${how} showed the first is a second one, on purpose`, async () => {
    const page = openLossy(new LostAnswerError('no answer'));
    await press(page, 'Pay');
    await see(page);
    assert.equal(await press(page, 'Pay'), 'AC-42');
  });
}

void test('AC1: the tasks shown before, drawn again with a later moment of the last pull, still bring the task made', async () => {
  const page = openLossy(new LostAnswerError('no answer'));
  const opened = makeOpenedShop([makeOwnTask()], USUAL_WORK);
  page.keeper.show(opened);
  await press(page, 'Pay');
  page.keeper.show(openedAgain(opened, { ...opened.plan, asOf: '2026-12-04T09:10' }));
  assert.equal(await press(page, 'Pay'), 'AC-41');
});

void test('AC1: a page drawn with no plan yet still brings the task made', async () => {
  const page = openLossy(new LostAnswerError('no answer'));
  await press(page, 'Pay');
  page.keeper.show('loading');
  assert.equal(await press(page, 'Pay'), 'AC-41');
});

/** The shop open with two tasks; a change of «Checkout» and a new task are not answered until `answer`. */
function openStuck() {
  const waiting: (() => void)[] = [];
  const stuck = async <Answer>(send: () => Promise<Answer>): Promise<Answer> => {
    await new Promise<void>((go) => void waiting.push(go));
    return send();
  };
  const store = (server: FakeOwnTasks) => ({
    newId: () => server.newId(),
    comment: server.comment.bind(server),
    add: (asked: Parameters<FakeOwnTasks['add']>[0]) => stuck(() => server.add(asked)),
    change: (key: string, asked: Parameters<FakeOwnTasks['change']>[1]) =>
      key === 'AC-1' ? stuck(() => server.change(key, asked)) : server.change(key, asked),
  });
  const items = [makeOwnTask(), makeOwnTask({ key: 'AC-2', title: 'Refunds' })];
  const answer = (): void => {
    for (const go of waiting.splice(0)) go();
  };
  return { page: new ShopPage(design, { items, work: USUAL_WORK, store }), answer };
}

/** Let everything that can go on go on. */
function idle(): Promise<void> {
  return new Promise((go) => setImmediate(go));
}

void test(
  'AC3: a save with no answer yet holds the next one of its own task, and no other task',
  { timeout: 5000 },
  async () => {
    const { page, answer } = openStuck();
    const [first, made] = [page.edit('AC-1', { title: 'Pay' }), page.make({ project: 'shop' }, { title: 'Sale' })];
    const said = page.say('AC-1', 'Paid?');
    await page.edit('AC-2', { title: 'Returns' });
    await idle();
    assert.deepEqual(page.server.asked, [{ was: { title: 'Refunds' }, task: { title: 'Returns' }, comment: null }]);
    answer();
    await Promise.all([first, made, said]);
    assert.equal(page.server.asked.length, 4);
  },
);

void test(
  'the plan is read again only once every task’s saves are answered, and a later one is noticed',
  { timeout: 5000 },
  async () => {
    const { page, answer } = openStuck();
    const seen: string[] = [];
    const saves = [page.edit('AC-1', { title: 'Pay' }), page.make({ project: 'shop' }, { title: 'Sale' })];
    const settled = page.keeper.settled().then((isOvertaken) => {
      seen.push('settled');
      return isOvertaken;
    });
    await page.edit('AC-2', { title: 'Returns' });
    await idle();
    assert.deepEqual(seen, []);
    answer();
    const isOvertaken = await settled;
    await Promise.all(saves);
    assert.equal(isOvertaken(), false);
    await page.edit('AC-2', { title: 'Refunds' });
    assert.equal(isOvertaken(), true);
  },
);

/** Whether the plan may be read again while this save has no answer. */
async function isFreeDuring(save: (page: ShopPage) => Promise<unknown>): Promise<boolean> {
  const { page, answer } = openStuck();
  let isFree = false;
  const saving = save(page);
  const settled = page.keeper.settled().then(() => {
    isFree = true;
  });
  await idle();
  const isFreeBefore = isFree;
  answer();
  await Promise.all([saving, settled]);
  return isFreeBefore;
}

void test(
  'a new task alone, or a change alone, with no answer yet holds the reading of the plan',
  { timeout: 5000 },
  async () => {
    const isFreeWhileMaking = await isFreeDuring((page) => page.make({ project: 'shop' }, { title: 'Sale' }));
    const isFreeWhileChanging = await isFreeDuring((page) => page.edit('AC-1', { title: 'Pay' }));
    assert.deepEqual([isFreeWhileMaking, isFreeWhileChanging], [false, false]);
  },
);

void test('a plan read while a save of another task was on its way is not shown, once that save is kept too', async () => {
  const gates = new Map<string, () => void>();
  const items = [makeOwnTask(), makeOwnTask({ key: 'AC-2', title: 'Refunds' })];
  const store = (server: FakeOwnTasks) => ({
    newId: () => server.newId(),
    comment: server.comment.bind(server),
    add: server.add.bind(server),
    change: async (key: string, asked: Parameters<FakeOwnTasks['change']>[1]) => {
      await new Promise<void>((go) => void gates.set(key, go));
      return server.change(key, asked);
    },
  });
  const page = new ShopPage(design, { items, work: USUAL_WORK, store });
  const first = page.move('AC-1', 'progress');
  const settled = page.keeper.settled();
  const second = page.move('AC-2', 'progress');
  await idle();
  gates.get('AC-1')?.();
  await first;
  const isOvertaken = await settled;
  const isEarly = isOvertaken();
  gates.get('AC-2')?.();
  await second;
  assert.deepEqual([isEarly, isOvertaken()], [true, true]);
});
