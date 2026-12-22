// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a money save answers one limited to some projects: the payment and the fee as the plan shows them, naming only
 * tasks and payments they see; the payments of a fee they do not see stay on it.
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

/** The procurements with a fee of the website for all four payments, and the fee. */
async function sharedFee(): Promise<readonly [CostsService, MemoryCosts, GanttCost]> {
  const [books, store] = await sharedBooks();
  const costs = new CostsService(store, books);
  const fee = makeFee({ project: 'acmewebsite', payments: ['PL-1', 'PL-2', 'PL-3', 'PL-5'] });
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

test('a fee edited by one who does not see all its payments answers those they see, and keeps the others', async () => {
  const [costs, store, fee] = await sharedFee();
  const sent = { ...fee, payments: [] };
  const edited = await costs.save(sent, costChange('cost.edit'), WEBSITE);
  assert.deepEqual(
    [fee.payments, edited.payments, (await store.get('CO-001'))?.payments],
    [['PL-1', 'PL-2', 'PL-3', 'PL-5'], [], ['PL-2', 'PL-3', 'PL-5']],
  );
});

test('a fee edited by one who sees every payment names those sent alone; one made a tool names none', async () => {
  const [costs, store, fee] = await sharedFee();
  const edited = await costs.save({ ...fee, payments: ['PL-1'] }, costChange('cost.edit'), 'all');
  const { payments: named, ...rest } = edited;
  const kept = (await store.get('CO-001'))?.payments;
  await costs.save({ ...rest, kind: 'tool' }, costChange('cost.edit'), WEBSITE);
  assert.deepEqual([named, kept, (await store.get('CO-001'))?.payments], [['PL-1'], ['PL-1'], undefined]);
});

test('a fee deleted and restored by one who does not see all its payments answers those they see', async () => {
  const [costs, store, fee] = await sharedFee();
  const sent = { ...fee, payments: ['PL-1'] };
  const gone = await costs.save(sent, costChange('cost.delete'), WEBSITE);
  const back = await costs.save(sent, costChange('cost.restore'), WEBSITE);
  assert.deepEqual(
    [gone.payments, back.payments, (await store.get('CO-001'))?.payments],
    [['PL-1'], ['PL-1'], ['PL-1', 'PL-2', 'PL-3', 'PL-5']],
  );
});

test('a procurement’s history tells its words to one who sees every project, to anyone else only who and when', async () => {
  const [costs, , fee] = await sharedFee();
  const edited = await costs.save({ ...fee, payments: ['PL-1'] }, MOVED, WEBSITE);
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
