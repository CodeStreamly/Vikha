// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a money save answers one limited to some projects: the payment as the plan shows it, naming only tasks they see,
 * and a procurement's history; and that a fee is changed, deleted and restored only by one who sees every payment it is
 * held with.
 *
 * @remarks
 * Of the fixtures' payments only the first is seen by one limited to the website: the others are here of the app, of no
 * project of the plan, and of the website with no day, so not on the chart. The first one's milestone is of the app.
 */
import assert from 'node:assert/strict';
import type { CostAction, CostChange, GanttCost } from '@vikha/domain';
import { test } from 'vitest';
import { CostsService } from '../../src/application/costs.ts';
import { PaymentsService, type Books } from '../../src/application/money.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { OutOfReachError } from '../../src/domain/seen.ts';
import { makePlanSources, receiptChange } from '../moneyServices.ts';
import { CLOCK, loadedPayments, makeFee, MemoryCosts, sourcedTasks } from '../support.ts';

/** The one project the person sees. */
const WEBSITE = ['acmewebsite'];

/** A change to a procurement by dev-1. */
function costChange(action: CostAction): CostChange {
  return { action, by: 'dev-1', comment: 'paid together', summary: action };
}

/** The change that moved a procurement to the website, in the page's words. */
const MOVED: CostChange = { ...costChange('cost.edit'), summary: 'project: Acme → Website' };

/** The books of the website and the app, and the procurements in them. */
async function sharedBooks(): Promise<readonly [Books, MemoryCosts]> {
  const [store, payments] = [new MemoryCosts(), await loadedPayments()];
  const [ofApp, undated] = [await payments.get('PL-2'), await payments.get('PL-5')];
  if (ofApp !== null) payments.stored.set('PL-2', { ...ofApp, project: 'acmeapp' });
  if (undated !== null) payments.stored.set('PL-5', { ...undated, dueByContract: null });
  const base = makePlanSources(payments, store);
  const moved = sourcedTasks().map((task) => (task.item.key === 'AC-2' ? { ...task, project: 'Acme — App' } : task));
  const plans = new PlanService({ ...base, tasks: { ...base.tasks, tasks: () => Promise.resolve(moved) } });
  return [{ payments, plans, clock: CLOCK }, store];
}

/** The refusal of one who does not see every project the procurement stands on. */
const NOT_SEEN = new OutOfReachError('this procurement stands on may save it');

/** The procurements with a fee of the website for these payments, and the fee. */
async function sharedFee(payments: string[]): Promise<readonly [CostsService, MemoryCosts, GanttCost]> {
  const [books, store] = await sharedBooks();
  const costs = new CostsService(store, books);
  const fee = makeFee({ project: 'acmewebsite', payments });
  return [costs, store, await costs.save(fee, costChange('cost.add'), 'all')];
}

/** The milestone of the first payment as a save by one seeing these projects answers it. */
async function milestoneAnswered(projects: 'all' | string[]): Promise<string | null> {
  const money = new PaymentsService((await sharedBooks())[0]);
  return (await money.save({ id: 'PL-1', seen: 0, projects }, [], receiptChange('receipt.delete'))).epic;
}

test('a receipt saved answers the payment with a milestone of another project left out', async () => {
  assert.deepEqual([await milestoneAnswered(WEBSITE), await milestoneAnswered('all')], [null, 'AC-2']);
});

test.each(['PL-2', 'PL-3', 'PL-5'])(
  'a fee paid for a payment of the website and for %s, which one limited to it does not see, is not theirs to change',
  async (unseen) => {
    const [costs, store, fee] = await sharedFee(['PL-1', unseen]);
    const before = await store.get('CO-001');
    const sent = { ...fee, amount: 900, payments: ['PL-1'] };
    await assert.rejects(costs.save(sent, costChange('cost.edit'), WEBSITE), NOT_SEEN);
    assert.deepEqual([await store.get('CO-001'), before?.payments], [before, ['PL-1', unseen]]);
  },
);

test('a fee that stands on another project too is not deleted by one who does not see it: it is kept as it was', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2']);
  const before = await store.get('CO-001');
  await assert.rejects(costs.save(fee, costChange('cost.delete'), WEBSITE), NOT_SEEN);
  assert.deepEqual([await store.get('CO-001'), await store.deleted('CO-001')], [before, null]);
});

test('a deleted fee that stood on another project too is not restored by one who does not see it: it stays deleted', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2']);
  await costs.save(fee, costChange('cost.delete'), 'all');
  const gone = await store.deleted('CO-001');
  await assert.rejects(costs.save(fee, costChange('cost.restore'), WEBSITE), NOT_SEEN);
  assert.deepEqual([await store.get('CO-001'), await store.deleted('CO-001')], [null, gone]);
});

test('a fee that stands only on the project a person sees is theirs to change, delete and restore', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1']);
  const edited = await costs.save({ ...fee, amount: 900 }, costChange('cost.edit'), WEBSITE);
  const gone = await costs.save(edited, costChange('cost.delete'), WEBSITE);
  const back = await costs.save(edited, costChange('cost.restore'), WEBSITE);
  assert.deepEqual(
    [edited.amount, gone.log.length, back.amount, back.payments, (await store.get('CO-001'))?.payments],
    [900, 3, 900, ['PL-1'], ['PL-1']],
  );
});

test('a fee of several projects is changed by one who sees every project, and stays paid for all its payments', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2']);
  const edited = await costs.save({ ...fee, amount: 900 }, costChange('cost.edit'), 'all');
  assert.deepEqual(
    [edited.amount, edited.payments, (await store.get('CO-001'))?.payments],
    [900, ['PL-1', 'PL-2'], ['PL-1', 'PL-2']],
  );
});

test('a fee edited by one who sees every payment names those sent alone; one made a tool names none', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2', 'PL-3', 'PL-5']);
  const edited = await costs.save({ ...fee, payments: ['PL-1'] }, costChange('cost.edit'), 'all');
  const { payments: named, ...rest } = edited;
  const kept = (await store.get('CO-001'))?.payments;
  await costs.save({ ...rest, kind: 'tool' }, costChange('cost.edit'), WEBSITE);
  assert.deepEqual([named, kept, (await store.get('CO-001'))?.payments], [['PL-1'], ['PL-1'], undefined]);
});

test('a procurement’s history tells its words to one who sees every project, to anyone else only who and when', async () => {
  const [costs, , fee] = await sharedFee(['PL-1']);
  const edited = await costs.save(fee, MOVED, WEBSITE);
  const whole = await costs.save(edited, costChange('cost.edit'), 'all');
  const line = { at: CLOCK.minute(), by: 'dev-1', summary: 'Procurement changed', comment: '' };
  assert.deepEqual(
    [edited.log, whole.log.map(({ summary, comment }) => [summary, comment])],
    [
      [
        { ...line, action: 'cost.add' },
        { ...line, action: 'cost.edit' },
      ],
      [
        ['cost.add', 'paid together'],
        ['project: Acme → Website', 'paid together'],
        ['cost.edit', 'paid together'],
      ],
    ],
  );
});

test('a procurement of a project a person does not see is not moved by them to one they see', async () => {
  const [books, store] = await sharedBooks();
  const costs = new CostsService(store, books);
  const kept = await costs.save(makeFee({ project: 'acmeapp', payments: [] }), costChange('cost.add'), 'all');
  const before = await store.get('CO-001');
  await assert.rejects(costs.save({ ...kept, project: 'acmewebsite' }, costChange('cost.edit'), WEBSITE), NOT_SEEN);
  assert.deepEqual([await store.get('CO-001'), before?.project], [before, 'acmeapp']);
});
