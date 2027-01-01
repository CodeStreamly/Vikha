// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses, types and priorities changed at the server from the page's lists: each change made over the entry as its
 * form was opened on it, a refusal told whole, once the page shows the lists as they are where they changed.
 *
 * @remarks
 * What GanttApp makes of it is `test/unit/presentation/workSettings.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkStatus } from '@vikha/domain';
import { entryCalled, makeLumenWork, makePriority, makeWorkStatus } from '@vikha/domain/testing';
import { ComingLaterError } from '../../../src/application/comingLater.ts';
import type { Opened } from '../../../src/application/loadPlan.ts';
import { ConflictError } from '../../../src/application/ports.ts';
import type { WindowWorkChange } from '../../../src/application/windowWork.ts';
import { WorkKeeper, type KeptLists, type WorkStore } from '../../../src/application/work.ts';
import { EntryChangedError, WorkRefusedError } from '../../../src/application/workRefusals.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { plan, reporter } from '../../fixtures.ts';
import { FakeWorkStore, makeKeptLists, makeOpenedWork } from '../../workLists.ts';

/** GanttApp's change of an entry of this id. */
function makeChange(over: Partial<WindowWorkChange> & Pick<WindowWorkChange, 'id'>): WindowWorkChange {
  return { action: 'work.edit', list: 'statuses', comment: '', summary: 's', ...over };
}

/** These lists with «In the cut» called this. */
function makeRenamed(lists: KeptLists, name: string): KeptLists {
  return { ...lists, statuses: lists.statuses.map((one) => (one.id === 'cut' ? { ...one, name } : one)) };
}

/** A page open on Lumen Works' lists over this store, whose plan read again fails with `failure` when it is given. */
function makeOpenPage(store: WorkStore & { readonly lists: KeptLists }, failure: Error | null = null) {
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
  keeper.show(makeOpenedWork(makeKeptLists()));
  return { keeper, drawn, reports: reports.reports };
}

/** GanttApp's save of this priority called «Renamed» on these lists, nothing said of which one a new task gets. */
function renamePriority(keeper: WorkKeeper, lists: KeptLists, id: string): Promise<KeptLists> {
  const seen = lists.priorities.find((one) => one.id === id) ?? assert.fail(`no priority «${id}»`);
  const priorities = lists.priorities.map((one) => (one.id === id ? { ...one, name: 'Renamed' } : one));
  return keeper.save({ ...lists, priorities }, makeChange({ action: 'priority.edit', list: 'priorities', id, seen }));
}

/** A store that refuses every change with this, holding Lumen Works' lists. */
function makeRefusing(refusal: Error): WorkStore & { readonly lists: KeptLists } {
  return { lists: makeKeptLists(), change: () => Promise.reject(refusal) };
}

/** «In the cut» as its form was opened on it, called this. */
function cutCalled(name = 'In the cut'): WorkStatus {
  return { ...entryCalled(makeLumenWork(), 'statuses', 'cut'), name };
}

/** Why a rename to «Montage» of «In the cut», its form opened when it was called `name`, is refused on this page. */
function refusedRename({ keeper }: ReturnType<typeof makeOpenPage>, name?: string): Promise<unknown> {
  const change = makeChange({ id: 'cut', seen: cutCalled(name) });
  return keeper.save(makeRenamed(makeKeptLists(), 'Montage'), change).then(
    () => null,
    (error: unknown) => error,
  );
}

void test('the comment goes with the change', async () => {
  const comments: string[] = [];
  const lists = makeRenamed(makeKeptLists(), 'Montage');
  const change = (_asked: unknown, comment: string): Promise<KeptLists> => {
    comments.push(comment);
    return Promise.resolve(lists);
  };
  const { keeper } = makeOpenPage({ lists, change });
  await keeper.save(lists, makeChange({ id: 'cut', seen: cutCalled(), comment: 'as the crew calls it' }));
  assert.deepEqual(comments, ['as the crew calls it']);
});

void test('a rename somebody else made and the person was not shown is never saved over, though the page changed another', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  store.lists = makeRenamed(makeKeptLists(), 'Editing');
  const lists = makeLumenWork();
  const statuses = [...lists.statuses, makeWorkStatus({ id: 's1' })];
  await page.keeper.save({ ...lists, statuses }, makeChange({ action: 'work.add', id: 's1' }));
  const why = await refusedRename(page);
  assert.ok(why instanceof ConflictError);
  assert.deepEqual([entryCalled(store.lists, 'statuses', 'cut').name, page.drawn.length], ['Editing', 1]);
});

void test('AC5: after a 409 the lists are read again and shown before the person is told, and the next change goes', async () => {
  const store = new FakeWorkStore(makeRenamed(makeKeptLists(), 'Editing'));
  const page = makeOpenPage(store);
  const steps: unknown[] = [];
  await page.keeper
    .save(makeRenamed(makeKeptLists(), 'Montage'), makeChange({ id: 'cut', seen: cutCalled() }))
    .catch((error: unknown) => {
      steps.push(
        page.drawn.map(({ plan: shown }) => shown?.work),
        error,
      );
    });
  assert.deepEqual(steps, [
    [makeRenamed(makeKeptLists(), 'Editing')],
    new EntryChangedError('The statuses and types changed', cutCalled('Editing')),
  ]);
  assert.deepEqual(
    [await refusedRename(page, 'Editing'), entryCalled(store.lists, 'statuses', 'cut').name],
    [null, 'Montage'],
  );
});

void test('#775: a change resolves with the lists as the server has them, what others changed meanwhile among them', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  store.lists = makeRenamed(makeKeptLists(), 'Editing');
  const { statuses } = makeLumenWork();
  const wanted = { ...makeLumenWork(), statuses: [...statuses, makeWorkStatus({ id: 's1' })] };
  const kept = await page.keeper.save(wanted, makeChange({ action: 'work.add', id: 's1', seen: null }));
  assert.equal(kept, store.lists);
  assert.deepEqual(
    [entryCalled(kept, 'statuses', 'Testing').id, entryCalled(kept, 'statuses', 'cut').name],
    ['server-1', 'Editing'],
  );
});

/** Whether each refusal is told whole, and how many times the plan was read again and shown for it. */
function toldOf(refusals: readonly Error[]): Promise<readonly (readonly [isWhole: boolean, drawn: number])[]> {
  const told = refusals.map(async (refusal) => {
    const page = makeOpenPage(makeRefusing(refusal));
    return [(await refusedRename(page)) === refusal, page.drawn.length] as const;
  });
  return Promise.all(told);
}

void test('AC5: a refusal is told whole, a taken name as taken, once the lists are read again and shown', async () => {
  const refusals = [
    new WorkRefusedError('It is taken', { field: 'name', kind: 'taken' }),
    new WorkRefusedError('It is the last one', { kind: 'last' }),
    new WorkRefusedError('3 tasks have it', { kind: 'used', n: 3 }),
    new WorkRefusedError('The tasks changed', { kind: 'changed' }),
  ];
  assert.deepEqual(await toldOf(refusals), [
    [true, 1],
    [true, 1],
    [true, 1],
    [true, 1],
  ]);
});

void test('AC5: a refused meaning, answers a project lacks, lists changed elsewhere and any other failure read nothing again', async () => {
  const refusals = [
    new WorkRefusedError('It is the last one', { field: 'means', kind: 'last' }),
    new WorkRefusedError('The project lacks it', { kind: 'lacks', keys: ['LUM-1'] }),
    new WorkRefusedError('Not every project is seen', { kind: 'elsewhere' }),
    new Error('HTTP 500'),
  ];
  assert.deepEqual(await toldOf(refusals), [
    [true, 0],
    [true, 0],
    [true, 0],
    [true, 0],
  ]);
});

void test('AC1: a priority added comes back among the lists under its own id, and stays there after a status is renamed', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const { keeper } = makeOpenPage(store);
  const [usual, later] = [makeKeptLists(), makePriority({ id: 'p1', name: 'Later' })];
  const wanted = { ...usual, priorities: [...usual.priorities, later], priority: 'p1' };
  const added = await keeper.save(wanted, makeChange({ action: 'priority.add', list: 'priorities', id: 'p1' }));
  const kept = await keeper.save(makeRenamed(added, 'Montage'), makeChange({ id: 'cut', seen: cutCalled() }));
  const ids = ['high', 'normal', 'low', 'server-1'];
  assert.deepEqual(
    [added, kept].map(({ priorities, priority }) => [priorities.map(({ id }) => id), priority]),
    [
      [ids, 'server-1'],
      [ids, 'server-1'],
    ],
  );
});

void test('AC1: the priority a new task gets, renamed, leaves the one somebody chose for new tasks meanwhile', async () => {
  const store = new FakeWorkStore(makeKeptLists());
  const { keeper } = makeOpenPage(store);
  store.lists = makeKeptLists({ priority: 'low' });
  const kept = await renamePriority(keeper, makeKeptLists(), 'normal');
  assert.deepEqual([kept.priority, kept.priorities[1]?.name], ['low', 'Renamed']);
});

void test('AC1: so it is where the page learned which one a new task gets from a save, or from a refresh', async () => {
  const low = makeKeptLists({ priority: 'low' });
  const saving = new FakeWorkStore(low);
  const saved = makeOpenPage(saving).keeper;
  const shown = await renamePriority(saved, makeKeptLists(), 'high');
  saving.lists = { ...shown, priority: 'high' };
  const refreshing = new FakeWorkStore(makeKeptLists({ priority: 'high' }));
  const refreshed: WorkKeeper = makeOpenPage(refreshing).keeper;
  const pulled = { data: { ...prepare(plan()), work: low } };
  assert.equal(await refreshed.refreshed(Promise.resolve(pulled)), pulled);
  const kept = [await renamePriority(saved, shown, 'low'), await renamePriority(refreshed, low, 'low')];
  assert.deepEqual(
    kept.map(({ priority }) => priority),
    ['high', 'high'],
  );
});

void test('AC1: a priority changed to be the one a new task gets is, as is one on a page that was told of none', async () => {
  const [chosen, untold] = [new FakeWorkStore(makeKeptLists()), new FakeWorkStore(makeKeptLists({ priority: 'high' }))];
  const page = makeOpenPage(untold).keeper;
  page.show(makeOpenedWork(makeLumenWork()));
  const kept = [
    await renamePriority(makeOpenPage(chosen).keeper, makeKeptLists({ priority: 'low' }), 'low'),
    await renamePriority(page, makeKeptLists(), 'normal'),
  ];
  assert.deepEqual(
    kept.map(({ priority }) => priority),
    ['low', 'normal'],
  );
});

void test('a change of what the server does not keep is refused as coming later, nothing sent and nothing read again', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  const change = makeChange({ action: 'set.add', list: 'sets', id: 'w1', seen: null });
  const why = await page.keeper.save(makeKeptLists(), change).catch((error: unknown) => error);
  assert.deepEqual(
    [why, store.asked, page.drawn],
    [new ComingLaterError('Vikha does not keep sets of types and statuses yet'), [], []],
  );
});

void test('a read again that fails is reported, and the person is still told that somebody changed the lists', async () => {
  const page = makeOpenPage(makeRefusing(new ConflictError('changed')), new Error('offline'));
  assert.deepEqual([await refusedRename(page), page.drawn], [new ConflictError('changed'), []]);
  assert.deepEqual(page.reports, [['offline', { action: 'read the statuses and types again' }]]);
});

void test('a change that does not say what the entry was is refused as changed, and nothing is sent', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  const why = await page.keeper.save(makeLumenWork(), makeChange({ id: 'cut' })).catch((error: unknown) => error);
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
