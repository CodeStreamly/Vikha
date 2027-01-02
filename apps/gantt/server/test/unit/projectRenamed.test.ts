// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project renamed in the tracker, through the use cases: its payments, procurements and their history stay on it,
 * the page is told its former names, and a payments file finds it by one.
 */
import assert from 'node:assert/strict';
import type { CostAction } from '@vikha/domain';
import { test } from 'vitest';
import { NotFoundError } from '../../src/application/money.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import type { RawPayment } from '../../src/domain/raw.ts';
import { termsOf } from '../../src/domain/stored.ts';
import { makeLogEntry, makeStoredTool } from '../factories.ts';
import { receiptChange, termsChange } from '../moneyServices.ts';
import {
  keptUnderId,
  makeKnown,
  makeProjectChange,
  originTasks,
  renamingCopy,
  tasksBesideLumen,
  type Renaming,
} from '../projects.ts';
import { paymentsDoc, sourcedTasks, sources } from '../support.ts';
import { rightsOn } from '../rights.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** Everything of the plan that names a project: the projects, then the payments' and the procurements' ones. */
async function told({ plans }: Renaming): Promise<unknown[]> {
  const { plan } = await plans.refresh();
  const of = (records: readonly { id: string | null; project: string | null }[] = []): unknown[] =>
    records.map(({ id, project }) => [id, project]);
  return [
    plan.projects.map(({ id, name, formerNames }) => [id, name, formerNames]),
    of(plan.payments),
    of(plan.costs),
    plan.unplaced?.map(({ id }) => id),
  ];
}

/** A copy that met the project only after its rename: its payments are kept under the id its first name gave. */
async function metLate(): Promise<Renaming> {
  const copy = await renamingCopy();
  copy.tracker.tasks = originTasks('Acme Shop');
  await copy.procurements.keep(makeStoredTool({ project: 'acmewebsite' }), makeLogEntry<CostAction>('cost.add'), 0);
  return copy;
}

/** The first line of the fixtures' payments file as a new one, of no client or task. */
function makeRow(): RawPayment {
  const [first] = paymentsDoc().payments ?? [];
  assert.ok(first !== undefined);
  return { ...first, id: 'PL-9', client: '', milestone_epic: null, invoice_task: null };
}

/** The payments of the fixtures' website, each on this project. */
function websitePayments(project: string): unknown[] {
  return ['PL-1', 'PL-2', 'PL-5'].map((id) => [id, project]);
}

test('AC1: payments and procurements stay on a project renamed in the tracker, its old name told with the day', async () => {
  const copy = await renamingCopy();
  await copy.procurements.keep(makeStoredTool({ project: 'acmewebsite' }), makeLogEntry<CostAction>('cost.add'), 0);
  const before = await told(copy);
  copy.tracker.tasks = originTasks('Lumen Works');
  copy.tracker.today = '2026-12-10';
  const kept = [websitePayments('acmewebsite'), [['CO-002', 'acmewebsite']], ['PL-3']];
  assert.deepEqual(
    [before, await told(copy)],
    [
      [[['acmewebsite', 'Acme — Website', undefined]], ...kept],
      [[['acmewebsite', 'Lumen Works', [{ name: 'Acme — Website', until: '2026-12-10' }]]], ...kept],
    ],
  );
});

test('AC1: records kept under the old name of a project met after its rename are on it', async () => {
  assert.deepEqual(await told(await metLate()), [
    [['acmeshop', 'Acme Shop', [{ name: 'Acme — Website', until: '2026-12-03' }]]],
    websitePayments('acmeshop'),
    [['CO-002', 'acmeshop']],
    ['PL-3'],
  ]);
});

test('AC1: one who sees the renamed project records money on its payment and changes its terms, first thing', async () => {
  const [receiving, changing] = [await metLate(), await metLate()];
  const opened = { id: 'PL-5', seen: 0, ...saverOf(rightsOn(['acmeshop'])) };
  const received = [{ date: '2026-12-02', amount: 10 }];
  const paid = await receiving.money.save(opened, received, receiptChange('receipt.edit'));
  const changed = await changing.money.change(opened, { terms: { title: 'Launch' } }, termsChange());
  assert.deepEqual(
    [paid.project, changed.project, changed.log?.[0]?.before?.project],
    ['acmeshop', 'acmeshop', 'acmeshop'],
  );
  await assert.rejects(
    receiving.money.save(
      { ...opened, seen: 1, ...saverOf(rightsOn(['acmewebsite'])) },
      received,
      receiptChange('receipt.edit'),
    ),
    NotFoundError,
  );
});

test('AC1: a line of the history from under the old name is of the renamed project', async () => {
  const copy = await metLate();
  const held = await copy.payments.get('PL-5');
  assert.ok(held !== null);
  const step = { ...makeLogEntry('payment.edit'), before: termsOf(held) };
  copy.payments.stored.set('PL-5', { ...held, log: [step, makeLogEntry('receipt.add')] });
  const { plan } = await copy.plans.last();
  const log = plan.payments?.find(({ id }) => id === 'PL-5')?.log;
  assert.deepEqual([log?.length, log?.[0]?.before?.project, log?.[1]?.before], [2, 'acmeshop', undefined]);
});

test('AC1: one who sees the renamed project changes, deletes and restores its procurement kept under the old name', async () => {
  const { costs, procurements } = await metLate();
  const change = (action: CostAction) => ({ action, by: 'dev-1', comment: 'fewer seats', summary: action });
  const held = await procurements.get('CO-002');
  const tool = { ...makeStoredTool({ project: 'acmeshop' }), amount: 30, currency: 'USD', log: [...(held?.log ?? [])] };
  await costs.save(tool, change('cost.delete'), saverOf(rightsOn(['acmeshop'])));
  const back = await costs.save(tool, change('cost.restore'), saverOf(rightsOn(['acmeshop'])));
  assert.deepEqual([held?.project, back.project], ['acmewebsite', 'acmeshop']);
});

test('a project known by its name alone keeps its records when another gets a former name that reads as its id', async () => {
  const copy = await renamingCopy();
  copy.tracker.tasks = tasksBesideLumen();
  await copy.procurements.keep(makeStoredTool({ project: 'lumenworks' }), makeLogEntry<CostAction>('cost.add'), 0);
  await keptUnderId(copy, 'PL-5', 'lumenworks');
  const opened = { id: 'acmewebsite', seen: 0, ...BY_ITSELF } as const;
  await copy.naming.change(opened, { formerNames: ['Lumen Works \u00e9'] }, makeProjectChange());
  const { plan } = await copy.plans.last();
  assert.deepEqual(
    [plan.payments?.find(({ id }) => id === 'PL-5')?.project, plan.costs?.map(({ project }) => project)],
    ['lumenworks', ['lumenworks']],
  );
  const received = [{ date: '2026-12-02', amount: 10 }];
  const saving = { id: 'PL-5', seen: 0, ...saverOf(rightsOn(['lumenworks'])) };
  const saved = await copy.money.save(saving, received, receiptChange('receipt.edit'));
  assert.equal(saved.project, 'lumenworks');
});

test('the projects are written once while the tasks tell nothing new, and never without a source', async () => {
  const [copy, unnamed] = [await renamingCopy(), await renamingCopy()];
  unnamed.tracker.tasks = sourcedTasks();
  await copy.plans.refresh();
  await copy.plans.refresh();
  await unnamed.plans.refresh();
  assert.deepEqual(
    [copy.projects.known, copy.projects.writes, unnamed.projects.known, unnamed.projects.writes],
    [[makeKnown()], 1, [], 0],
  );
});

test('AC4: a line of the payments file finds the project by a former name', async () => {
  const copy = await renamingCopy([makeKnown({ formerNames: [{ name: 'Lumen Works', until: '2026-11-01' }] })]);
  const row = { ...makeRow(), project: 'lumen works' };
  await copy.money.importFile({ read: () => Promise.resolve({ payments: [row] }) });
  assert.equal((await copy.payments.get('PL-9'))?.project, 'acmewebsite');
});

test('a line of the payments file with no project is kept without one, though a project has no Latin letter', async () => {
  const copy = await renamingCopy();
  copy.tracker.tasks = originTasks('Κήπος', 'Κήπος');
  const rows = ['', ' ', 'Κήπος'].map((project, at) => ({ ...makeRow(), id: `PL-1${String(at)}`, project }));
  await copy.money.importFile({ read: () => Promise.resolve({ payments: rows }) });
  const kept = await copy.payments.all();
  const { plan } = await copy.plans.last();
  assert.deepEqual(
    [
      plan.projects.map(({ id }) => id),
      kept.filter(({ id }) => id.startsWith('PL-1') && id !== 'PL-1').map(({ id, project }) => [id, project]),
    ],
    [
      ['none'],
      [
        ['PL-10', null],
        ['PL-11', null],
        ['PL-12', 'none'],
      ],
    ],
  );
});

test('AC1: a renamed project keeps the priority set under its former name until one is set under the new', () => {
  const known = [makeKnown({ formerNames: [{ name: 'Lumen Works', until: '2026-11-01' }] })];
  const rank = (priorities: Record<string, number>): number | undefined =>
    buildPlan(sources({ known, priorities })).projects[0]?.priority;
  assert.deepEqual([rank({}), rank({ 'Lumen Works': 7 }), rank({ 'Lumen Works': 7, 'Acme — Website': 3 })], [0, 7, 3]);
});
