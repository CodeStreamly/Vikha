// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types changed at the server from the page's lists: each change made over the entry as its form was
 * opened on it, a refusal told once the page shows the lists as they are.
 *
 * @remarks
 * What GanttApp makes of it is `test/unit/presentation/workSettings.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkLists } from '@vikha/domain';
import { entryCalled, makeLumenWork, makeWorkStatus } from '@vikha/domain/testing';
import type { Opened } from '../../../src/application/loadPlan.ts';
import { ConflictError } from '../../../src/application/ports.ts';
import { WorkKeeper, WorkRefusedError, type WorkStore } from '../../../src/application/work.ts';
import type { WindowWorkChange } from '../../../src/application/workChange.ts';
import { plan, reporter } from '../../fixtures.ts';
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

/** «In the cut» as its form was opened on it, called this. */
function cutCalled(name = 'In the cut'): NonNullable<WindowWorkChange['seen']> {
  return { ...entryCalled(makeLumenWork(), 'statuses', 'cut'), name };
}

/** Why a rename to «Montage» of «In the cut», its form opened when it was called `name`, is refused on this page. */
function refusedRename({ keeper }: ReturnType<typeof makeOpenPage>, name?: string): Promise<unknown> {
  const change = makeChange({ id: 'cut', seen: cutCalled(name) });
  return keeper.save(makeRenamed(makeLumenWork(), 'Montage'), change).then(
    () => null,
    (error: unknown) => error,
  );
}

void test('the comment goes with the change', async () => {
  const comments: string[] = [];
  const lists = makeRenamed(makeLumenWork(), 'Montage');
  const change = (_asked: unknown, comment: string): Promise<WorkLists> => {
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
  await page.keeper
    .save(makeRenamed(makeLumenWork(), 'Montage'), makeChange({ id: 'cut', seen: cutCalled() }))
    .catch((error: unknown) => {
      steps.push(
        page.drawn.map(({ plan: shown }) => shown?.work),
        error,
      );
    });
  assert.deepEqual(steps, [
    [makeRenamed(makeLumenWork(), 'Editing')],
    new ConflictError('The statuses and types changed'),
  ]);
  assert.deepEqual(
    [await refusedRename(page, 'Editing'), entryCalled(store.lists, 'statuses', 'cut').name],
    [null, 'Montage'],
  );
});

void test('#775: a change resolves with the lists as the server has them, what others changed meanwhile among them', async () => {
  const store = new FakeWorkStore(makeLumenWork());
  const page = makeOpenPage(store);
  store.lists = makeRenamed(makeLumenWork(), 'Editing');
  const { statuses } = makeLumenWork();
  const wanted = { ...makeLumenWork(), statuses: [...statuses, makeWorkStatus({ id: 's1' })] };
  const kept = await page.keeper.save(wanted, makeChange({ action: 'work.add', id: 's1', seen: null }));
  assert.equal(kept, store.lists);
  assert.deepEqual(
    [entryCalled(kept, 'statuses', 'Testing').id, entryCalled(kept, 'statuses', 'cut').name],
    ['server-1', 'Editing'],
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
