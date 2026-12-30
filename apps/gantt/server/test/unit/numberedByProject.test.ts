// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of a project kept in Vikha numbered by its key through the use cases: made, numbered anew with the project,
 * sent to another one, and found by every key they had, with what is kept of them (#816).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PaymentsService } from '../../src/application/money.ts';
import type { TaskAsker } from '../../src/application/ownTasks.ts';
import { PlanService } from '../../src/application/refresh.ts';
import type { ProjectAsked } from '../../src/domain/makingProjects.ts';
import { makeDismissed, MemoryDecisions } from '../decisions.ts';
import { MemoryTasks, tasksOver } from '../memoryTasks.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeAdding, makeAsked, makeHarbor, makeMaker } from '../ownProjects.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { makeViewer } from '../planning.ts';
import { makeProjectChange, MemoryProjects, namingOver } from '../projects.ts';
import { importedDoc, MemoryPayments, storedPayment } from '../support.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

/** Dana, who sees everything, asking of the tasks. */
const DANA: TaskAsker = { viewer: makeViewer(ROLE_TEMPLATES.manager), by: 'dev-1' };

/** The use cases of a workspace at `acme` that keeps «Harbor», its code this (none: from before), and what is decided. */
function harbor(code: string | null = 'VH', decisions = new MemoryDecisions()) {
  const projects = new MemoryProjects([makeHarbor(code === null ? {} : { code })]);
  const [store, payments] = [new MemoryTasks(undefined, projects), new MemoryPayments()];
  const sources = { ...makePlanSources(payments), projects, ownTasks: store, decisions };
  const plans = new PlanService(sources);
  const books = { plans, clock: sources.clock };
  const naming = namingOver(projects, books);
  const tasks = tasksOver(store, books);
  return {
    ...{ tasks, payments, plans, money: new PaymentsService({ ...books, payments }) },
    /** Make tasks called so in the project, one after another; their keys. */
    add: async (project: string, ...titles: string[]): Promise<string[]> => {
      const keys: string[] = [];
      for (const title of titles) keys.push((await tasks.add(DANA, makeTaskAdding({ title, project }))).key);
      return keys;
    },
    make: (over: Partial<ProjectAsked>) => naming.add(makeMaker(), makeAsked(over), makeAdding()),
    /** Give «Harbor» this key. */
    key: async (next: string) => {
      const seen = projects.known.find(({ id }) => id === 'harbor')?.log?.length ?? 0;
      return naming.change({ id: 'harbor', seen, rights: OWNERS_RIGHTS }, { code: next }, makeProjectChange());
    },
    /** Every own task by its title, with the keys it has and had. */
    called: async () =>
      (await plans.last()).plan.items
        .filter(({ kind }) => kind !== undefined)
        .map(({ title, key, formerKeys = [] }) => [title, key, ...formerKeys]),
  };
}

test('AC1: the tasks of each project are numbered from 1 by its own key', async () => {
  const { add, make } = harbor();
  const pier = await make({ name: 'Pier side' });
  assert.equal(pier.code, 'PS');
  assert.deepEqual(
    [await add('harbor', 'Cart', 'Pay'), await add(pier.id, 'Deck'), await add('harbor', 'Ship')],
    [['VH-1', 'VH-2'], ['PS-1'], ['VH-3']],
  );
});

test('AC3, AC4: another key numbers every task anew, and each is found by every key it had', async () => {
  const { add, key, called, tasks } = harbor();
  await add('harbor', 'Cart', 'Pay');
  const change = makeTaskChanging({ blocks: [] }, { blocks: ['VH-2'] });
  await tasks.change(DANA, 'VH-1', change);
  assert.equal((await key('hb')).code, 'HB');
  assert.deepEqual(await called(), [
    ['Cart', 'HB-1', 'VH-1'],
    ['Pay', 'HB-2', 'VH-2'],
  ]);
  const read = await tasks.read(DANA, 'vh-1');
  assert.deepEqual([read.key, read.blocks], ['HB-1', ['HB-2']]);
  const said = await tasks.changeSaid(DANA, 'VH-2', { task: { title: 'Paid' }, comment: null });
  assert.deepEqual([said.key, said.title], ['HB-2', 'Paid']);
  assert.deepEqual(await add('harbor', 'Ship'), ['HB-3']);
  await key('VH');
  assert.deepEqual(await add('harbor', 'Dock'), ['VH-4']);
  assert.deepEqual((await called())[0], ['Cart', 'VH-1', 'VH-1', 'HB-1']);
});

test('AC2: no other project takes a key this one’s tasks had', async () => {
  const { add, key, make } = harbor();
  await add('harbor', 'Cart');
  await key('HB');
  await assert.rejects(make({ name: 'Pier', code: 'VH' }), { field: 'code', message: '«VH» is taken by «Harbor»' });
});

test('AC2: no project is made with, or changed to, a key the tasks of another or of the tracker are called by', async () => {
  const { add, key, make, tasks } = harbor();
  const pier = await make({ name: 'Pier' });
  await add(pier.id, 'Deck');
  await tasks.change(DANA, 'PIER-1', makeTaskChanging({ project: pier.id }, { project: 'harbor' }));
  await add('harbor', 'Cart');
  await add(pier.id, 'Rail');
  await tasks.change(DANA, 'VH-2', makeTaskChanging({ project: 'harbor' }, { project: pier.id }));
  await key('HB');
  const refused = { field: 'code', kind: 'name-taken' };
  await assert.rejects(key('VH'), { ...refused, message: '«VH» is taken by «Pier»' });
  await assert.rejects(key('AC'), { ...refused, message: '«AC» is taken by «Acme — Website»' });
  await assert.rejects(make({ name: 'Quay', code: 'AC' }), { ...refused, said: 'AC' });
});

test('AC3: a payment, a mark and a problem said not to be one are still of the task they were of', async () => {
  const dismissed = [makeDismissed({ id: 'overdue:VH-1', project: 'harbor' })];
  const marks = [{ item: 'VH-1', mark: 'shared', isOn: true } as const];
  const { add, key, payments, plans, money } = harbor('VH', new MemoryDecisions({ dismissed, marks }));
  await add('harbor', 'Cart', 'Pay');
  await payments.load({ ...importedDoc(), payments: [] }, '2026-12-01T10:00');
  payments.stored.set('PL-1', { ...storedPayment('PL-1'), project: 'harbor', epic: 'VH-1', task: 'VH-2' });
  const paidFor = async (): Promise<unknown> => {
    const [paid] = (await plans.last()).plan.payments ?? [];
    return [paid?.epic, paid?.task];
  };
  assert.deepEqual(await paidFor(), ['VH-1', 'VH-2']);
  await key('HB');
  const { plan } = await plans.last();
  assert.deepEqual(
    [await paidFor(), plan.marks, plan.dismissed?.map(({ id }) => id)],
    [['HB-1', 'HB-2'], { 'HB-1': { shared: true } }, ['overdue:HB-1']],
  );
  const opened = { id: 'PL-1', seen: storedPayment('PL-1').log.length, rights: OWNERS_RIGHTS } as const;
  const change = { action: 'payment.edit', by: 'pm-1', comment: 'agreed', summary: '' } as const;
  const answered = await money.change(opened, { terms: { title: 'Second half' } }, change);
  assert.deepEqual([answered.epic, answered.task], ['HB-1', 'HB-2']);
});

test('AC5: a task sent to another project takes its next key, with every task under it, and the old ones find them', async () => {
  const { add, make, tasks, called } = harbor();
  const { id } = await make({ name: 'Pier' });
  await add(id, 'Deck');
  const epic = makeTaskAdding({ title: 'Launch', kind: 'epic' });
  const { key } = await tasks.add(DANA, epic);
  await tasks.add(DANA, makeTaskAdding({ title: 'Cart', parent: key }));
  const moved = await tasks.change(DANA, key, makeTaskChanging({ project: 'harbor' }, { project: id }));
  assert.deepEqual([moved.key, moved.formerKeys, moved.project], ['PIER-2', ['VH-1'], id]);
  assert.deepEqual(await called(), [
    ['Deck', 'PIER-1'],
    ['Launch', 'PIER-2', 'VH-1'],
    ['Cart', 'PIER-3', 'VH-2'],
  ]);
  assert.equal((await tasks.read(DANA, 'VH-2')).parent, 'PIER-2');
  assert.deepEqual([await add('harbor', 'Ship'), await add(id, 'Rail')], [['VH-3'], ['PIER-4']]);
});

test('AC6: a project from before with no key goes on by the workspace’s start, till it is given one', async () => {
  const { add, key, make, tasks, called } = harbor(null);
  assert.deepEqual(await add('harbor', 'Cart', 'Pay'), ['ACME-1', 'ACME-2']);
  const { id } = await make({ name: 'Acme' });
  await add(id, 'Deck');
  const back = await tasks.change(DANA, 'ACMEA-1', makeTaskChanging({ project: id }, { project: 'harbor' }));
  assert.equal(back.key, 'ACMEA-1');
  await key('HB');
  assert.deepEqual(
    (await called()).map(([, now, ...had]) => [now, had]),
    [
      ['HB-1', ['ACME-1']],
      ['HB-2', ['ACME-2']],
      ['HB-3', ['ACMEA-1']],
    ],
  );
});
