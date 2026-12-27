// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types changed at the server from the page's lists: each change made over what the person was last
 * shown, a refusal told once the page shows the lists as they are.
 *
 * @remarks
 * What GanttApp makes of it is `test/unit/presentation/workSettings.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkLists } from '@vikha/domain';
import { entryCalled, makeLumenWork, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import type { Opened } from '../../../src/application/loadPlan.ts';
import { ConflictError } from '../../../src/application/ports.ts';
import { WorkKeeper, WorkRefusedError, type WorkStore } from '../../../src/application/work.ts';
import type { WindowWorkChange } from '../../../src/application/workChange.ts';
import { plan, reporter } from '../../fixtures.ts';
import { makeOwnTask } from '../../ownTasks.ts';
import { FakeWorkStore, makeOpenedWork } from '../../workLists.ts';

/** GanttApp's change of an entry of this id. */
function makeChange(over: Partial<WindowWorkChange> & Pick<WindowWorkChange, 'id'>): WindowWorkChange {
  return { action: 'work.edit', list: 'statuses', comment: '', summary: 's', ...over };
}

/** These lists with «In the cut» called this. */
function makeRenamed(lists: WorkLists, name: string): WorkLists {
  return { ...lists, statuses: lists.statuses.map((one) => (one.id === 'cut' ? { ...one, name } : one)) };
}

/** A page open on Lumen Works' lists over this store, whose plan read again fails with `failure` when it is given. */
function makeOpenPage(store: WorkStore & { readonly lists: WorkLists }, failure: Error | null = null) {
  const [reports, drawn]: [ReturnType<typeof reporter>, Opened[]] = [reporter(), []];
  const last = async () => {
    await new Promise((read) => setImmediate(read));
    if (failure !== null) throw failure;
    return { ...plan(), work: store.lists };
  };
  const draw = (opened: Opened): void => {
    drawn.push(opened);
    keeper.show(opened);
  };
  const keeper = new WorkKeeper({ store, plan: { last }, draw, reporter: reports });
  keeper.show(makeOpenedWork(makeLumenWork()));
  return { keeper, drawn, reports: reports.reports };
}

/** A store that refuses every change with this, holding Lumen Works' lists. */
function makeRefusing(refusal: Error): WorkStore & { readonly lists: WorkLists } {
  return { lists: makeLumenWork(), change: () => Promise.reject(refusal) };
}

/** Why a rename of «In the cut» is refused on this page. */
function refusedRename({ keeper }: ReturnType<typeof makeOpenPage>): Promise<unknown> {
  return keeper.save(makeRenamed(makeLumenWork(), 'Montage'), makeChange({ id: 'cut' })).then(
    () => null,
    (error: unknown) => error,
  );
}

/** Lumen Works' lists with a status `s1` and a type `t1` through it, both added on this page. */
async function addedOn({ keeper }: ReturnType<typeof makeOpenPage>): Promise<WorkLists> {
  const { statuses, types } = makeLumenWork();
  const lists = {
    statuses: [...statuses, makeWorkStatus({ id: 's1' })],
    types: [...types, makeWorkType({ id: 't1', statuses: ['ideas', 's1', 'aired'] })],
  };
  await keeper.save(lists, makeChange({ action: 'work.add', id: 's1' }));
  await keeper.save(lists, makeChange({ action: 'work.add', list: 'types', id: 't1' }));
  return lists;
}

void test('the comment goes with the change', async () => {
  const comments: string[] = [];
  const lists = makeRenamed(makeLumenWork(), 'Montage');
  const change = (_asked: unknown, comment: string): Promise<WorkLists> => {
    comments.push(comment);
    return Promise.resolve(lists);
  };
  const { keeper } = makeOpenPage({ lists, change });
  await keeper.save(lists, makeChange({ id: 'cut', comment: 'as the crew calls it' }));
  assert.deepEqual(comments, ['as the crew calls it']);
});

void test('a rename somebody else made and the person was not shown is never saved over, though the page changed another', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  store.lists = makeRenamed(makeLumenWork(), 'Editing');
  const lists = makeLumenWork();
  const statuses = [...lists.statuses, makeWorkStatus({ id: 's1' })];
  await page.keeper.save({ ...lists, statuses }, makeChange({ action: 'work.add', id: 's1' }));
  const why = await refusedRename(page);
  assert.ok(why instanceof ConflictError);
  assert.deepEqual([entryCalled(store.lists, 'statuses', 'cut').name, page.drawn.length], ['Editing', 1]);
});

void test('AC5: after a 409 the lists are read again and shown before the person is told, and the next change goes', async () => {
  const store = new FakeWorkStore(makeRenamed(makeLumenWork(), 'Editing'));
  const page = makeOpenPage(store);
  const steps: unknown[] = [];
  await page.keeper.save(makeRenamed(makeLumenWork(), 'Montage'), makeChange({ id: 'cut' })).catch((error: unknown) => {
    steps.push(
      page.drawn.map(({ plan: shown }) => shown?.work),
      error,
    );
  });
  assert.deepEqual(steps, [
    [makeRenamed(makeLumenWork(), 'Editing')],
    new ConflictError('The statuses and types changed'),
  ]);
  assert.deepEqual([await refusedRename(page), entryCalled(store.lists, 'statuses', 'cut').name], [null, 'Montage']);
});

void test('AC5: an entry added on this page keeps the page’s id once the lists are read again, so its open form stays its', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  const lists = await addedOn(page);
  store.lists = makeRenamed(store.lists, 'Editing');
  await refusedRename(page);
  const drawn = page.drawn.map(({ plan: shown }) => [
    shown?.work?.statuses.map(({ id }) => id),
    shown?.work?.types.map(({ id, statuses: own }) => [id, own]),
  ]);
  await page.keeper.save(lists, makeChange({ action: 'work.remove', list: 'types', id: 't1' }));
  assert.deepEqual(
    [drawn, store.lists.types.map(({ id }) => id)],
    [
      [
        [
          ['ideas', 'cut', 's1', 'aired'],
          [
            ['epic', null],
            ['shoot', ['ideas', 'aired']],
            ['t1', ['ideas', 's1', 'aired']],
            ['subtask', null],
          ],
        ],
      ],
      ['epic', 'shoot', 'subtask'],
    ],
  );
});

void test('AC5: a refusal of the name, the statuses or a removal is said as a change of somebody else’s, the lists read again', async () => {
  const refused = ['name', 'statuses', 'id'].map(async (field) => {
    const refusal = new WorkRefusedError(field, 'It cannot be kept');
    const page = makeOpenPage(makeRefusing(refusal));
    const why = await refusedRename(page);
    return why instanceof ConflictError ? [why.message, why.cause === refusal, page.drawn.length] : why;
  });
  const told = ['It cannot be kept', true, 1];
  assert.deepEqual(await Promise.all(refused), [told, told, told]);
});

void test('AC5: a removal refused for tasks that got the entry meanwhile is said in its own words, the plan read again', async () => {
  const refusal = new WorkRefusedError('to', '3 tasks have it now, choose where they go');
  const page = makeOpenPage(makeRefusing(refusal));
  assert.deepEqual([(await refusedRename(page)) === refusal, page.drawn.length], [true, 1]);
});

void test('a task goes by the server’s ids of a status and a type added on the page, any other task as it is', async () => {
  const page = makeOpenPage(new FakeWorkStore(makeLumenWork()));
  const [status, type] = [makeWorkStatus({ id: 'made-1' }), makeWorkType({ id: 'made-2' })];
  const lumen = makeLumenWork();
  const [one, two] = [
    { ...lumen, statuses: [...lumen.statuses, status] },
    { ...lumen, statuses: [...lumen.statuses, status], types: [...lumen.types, type] },
  ];
  await page.keeper.save(one, makeChange({ action: 'work.add', id: 'made-1' }));
  await page.keeper.save(two, makeChange({ action: 'work.add', list: 'types', id: 'made-2' }));
  const made = page.keeper.idsKept(makeOwnTask({ state: 'made-1', kind: 'made-2' }));
  assert.deepEqual(made, makeOwnTask({ state: 'server-1', kind: 'server-2' }));
  const { kind: _kind, state: _state, ...bare } = makeOwnTask();
  assert.deepEqual([page.keeper.idsKept(makeOwnTask()), page.keeper.idsKept(bare)], [makeOwnTask(), bare]);
});

void test('AC5: a refused meaning and any other failure are said with the server’s reason, and nothing is read again', async () => {
  const refusals = [new WorkRefusedError('means', 'It is the last one'), new Error('HTTP 500')];
  const seen = refusals.map(async (refusal) => {
    const page = makeOpenPage(makeRefusing(refusal));
    return [(await refusedRename(page)) === refusal, page.drawn.length];
  });
  assert.deepEqual(await Promise.all(seen), [
    [true, 0],
    [true, 0],
  ]);
});

void test('a read again that fails is reported, and the person is still told that somebody changed the lists', async () => {
  const page = makeOpenPage(makeRefusing(new ConflictError('changed')), new Error('offline'));
  assert.deepEqual([await refusedRename(page), page.drawn], [new ConflictError('changed'), []]);
  assert.deepEqual(page.reports, [['offline', { action: 'read the statuses and types again' }]]);
});

void test('a change of an entry the lists shown do not hold is refused as changed, and nothing is sent', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  const why = await page.keeper.save(makeLumenWork(), makeChange({ id: 'gone' })).catch((error: unknown) => error);
  assert.deepEqual(
    [why, store.asked, page.drawn.length],
    [new ConflictError('The statuses and types changed since this page read them'), [], 1],
  );
});

void test('before any plan is shown a change is refused as changed, and nothing is drawn', async () => {
  const [store, drawn]: [FakeWorkStore, Opened[]] = [new FakeWorkStore(makeLumenWork()), []];
  const reports = reporter();
  const ports = { store, plan: { last: () => Promise.resolve(plan()) }, reporter: reports };
  const keeper = new WorkKeeper({ ...ports, draw: (opened) => drawn.push(opened) });
  keeper.show('loading');
  const why = await keeper.save(makeLumenWork(), makeChange({ id: 'cut' })).catch((error: unknown) => error);
  assert.ok(why instanceof ConflictError);
  assert.deepEqual([store.asked, drawn, reports.reports], [[], [], []]);
});

void test('a refreshed plan’s lists are what the next change is made over, a plan with none leaving them as they were', async () => {
  const store = new FakeWorkStore(makeRenamed(makeLumenWork(), 'Editing'));
  const page = makeOpenPage(store);
  const refreshed = { data: { ...plan(), byKey: {}, work: store.lists } };
  assert.equal(await page.keeper.refreshed(Promise.resolve(refreshed)), refreshed);
  await page.keeper.refreshed(Promise.resolve({ data: { ...plan(), byKey: {} } }));
  page.keeper.show({ plan: plan(), strip: '', state: 'ready' });
  page.keeper.show({ plan: null, strip: '', state: 'error', code: null });
  assert.deepEqual([await refusedRename(page), entryCalled(store.lists, 'statuses', 'cut').name], [null, 'Montage']);
});

void test('a type said to be no work is refused with its reason and nothing is sent; one said to be work is saved', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const { keeper } = makeOpenPage(store);
  const saving = (means: 'work' | 'question'): Promise<unknown> => {
    const other = { ...makeWorkType({ id: 'asking', name: 'Question' }), means: 'question' as const };
    const types = [other, { ...makeWorkType({ id: 'shoot', name: 'Filming' }), means }];
    return keeper.save({ ...makeLumenWork(), types }, makeChange({ list: 'types', id: 'shoot' }));
  };
  await assert.rejects(saving('question'), /^Error: What a type means is not kept in Vikha yet: leave it as work$/u);
  assert.deepEqual(store.asked, []);
  await saving('work');
  assert.equal(entryCalled(store.lists, 'types', 'shoot').name, 'Filming');
});
