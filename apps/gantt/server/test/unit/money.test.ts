// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The money use cases: the one-time import, recording money received, procurements and fees, and the NBU rate of a
 * day, with a fake for every port.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { CostAction, CostChange } from '@vikha/domain';
import { CostsService } from '../../src/application/costs.ts';
import { NotFoundError } from '../../src/application/money.ts';
import { RateService } from '../../src/application/rates.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { ConflictError } from '../../src/domain/conflict.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { OutOfReachError } from '../../src/domain/seen.ts';
import { receiptShown } from '../../src/domain/stored.ts';
import {
  CLOCK,
  teamFile,
  FakeNbu,
  importedDoc,
  loadedPayments,
  makeFee,
  MemoryCosts,
  MemoryPayments,
  MemoryRates,
  paymentsDoc,
  storedPayment,
} from '../support.ts';
import { makePlanSources, paymentsService } from '../moneyServices.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsOn } from '../rights.ts';

/** The costs service, its store and its plans, over the fixtures' payments. */
async function costsService(): Promise<readonly [CostsService, MemoryCosts, PlanService]> {
  const store = new MemoryCosts();
  const payments = await loadedPayments();
  const plans = new PlanService(makePlanSources(payments, store));
  return [new CostsService(store, { payments, plans, clock: CLOCK, team: teamFile() }), store, plans];
}

/** A change to a procurement by dev-1. */
function costChange(action: CostAction): CostChange {
  return { action, by: 'dev-1', comment: 'from the payments sheet', summary: action };
}

test('the import fills the store and the plan, once', async () => {
  const store = new MemoryPayments();
  const [money, plans] = paymentsService(store);
  const file = { read: () => Promise.resolve(paymentsDoc()) };
  const gaps = await money.importFile(file);
  assert.equal((await store.all()).length, 4);
  assert.equal(gaps[0], 'added: PL-1, PL-2, PL-3, PL-5');
  assert.ok(gaps.includes('PL-3: no project of the plan matches «Unknown»; kept without a project'));
  assert.equal((await plans.last()).plan.paymentsAsOf, '2026-12-03T14:05');
  assert.deepEqual(await money.importFile(file), ['added: nothing new']);
});

test('an import tells what could not be placed only of the payments it adds', async () => {
  const store = new MemoryPayments();
  await store.load({ ...importedDoc(), payments: [storedPayment('PL-3')] }, '2026-12-01T10:00');
  const [money] = paymentsService(store);
  const [added, ...gaps] = await money.importFile({ read: () => Promise.resolve(paymentsDoc()) });
  assert.deepEqual([added, gaps.filter((gap) => gap.startsWith('PL-3'))], ['added: PL-1, PL-2, PL-5', []]);
});

test('the import needs the file', async () => {
  const [money] = paymentsService(new MemoryPayments());
  await assert.rejects(
    money.importFile({ read: () => Promise.resolve(null) }),
    new RefusedError('no payments file to import'),
  );
});

test('a save logs the change and returns the payment as drawn', async () => {
  const [money] = paymentsService(await loadedPayments());
  const [gone] = storedPayment('PL-5').received.map(receiptShown);
  assert.ok(gone);
  const change = { action: 'receipt.delete', by: 'dev-1', comment: 'duplicate', summary: 'Removed 100 $' } as const;
  const saved = await money.save({ id: 'PL-5', seen: 0, rights: OWNERS_RIGHTS }, [], change);
  assert.deepEqual([saved.received, saved.epic], [[], null]);
  const receipt = { before: { ...gone, currency: 'USD' }, after: null };
  assert.deepEqual(saved.log, [{ at: '2026-12-03T14:05', ...change, receipt }]);
});

test('a second save of a payment opened before the first is refused naming it, and the first is kept', async () => {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  const change = { action: 'receipt.delete', by: 'dev-1', comment: 'duplicate', summary: 'Removed 100 $' } as const;
  await money.save({ id: 'PL-5', seen: 0, rights: OWNERS_RIGHTS }, [], change);
  const late = { ...change, by: 'pm-1', summary: 'Removed 50 $' };
  await assert.rejects(
    money.save({ id: 'PL-5', seen: 0, rights: OWNERS_RIGHTS }, [], late),
    new ConflictError(
      'This payment changed since you opened it: 2026-12-03T14:05 dev-1 - Removed 100 $. ' +
        'Reload the page and enter your change again.',
    ),
  );
  assert.deepEqual(
    (await store.get('PL-5'))?.log.map((e) => e.summary),
    ['Removed 100 $'],
  );
});

test.each(['PL-404', 'PL-3'])('only payments on the chart can be saved: %s', async (id) => {
  const [money] = paymentsService(await loadedPayments());
  const change = { action: 'receipt.delete', by: 'dev-1', comment: 'c', summary: 's' } as const;
  await assert.rejects(money.save({ id, seen: 0, rights: OWNERS_RIGHTS }, [], change), new NotFoundError(id));
});

test('a rate is asked of the NBU once', async () => {
  const nbu = new FakeNbu();
  const rates = new RateService(nbu, new MemoryRates(), CLOCK);
  assert.equal(await rates.usdPer('2026-12-01', 'EUR'), 1.15);
  assert.equal(await rates.usdPer('2026-12-01', 'EUR'), 1.15);
  assert.deepEqual(nbu.asked, ['EUR', 'USD']);
});

test('dollars, unknown currencies, the NBU down and the future', async () => {
  const rates = new RateService(new FakeNbu(), new MemoryRates(), CLOCK);
  assert.equal(await rates.usdPer('2026-12-01', 'USD'), 1);
  assert.equal(await rates.usdPer('2026-12-01', 'USDT'), null);
  await assert.rejects(rates.usdPer('2025-12-01', 'EUR'), /NBU down/);
  await assert.rejects(rates.usdPer('2026-12-04', 'EUR'), new RefusedError('no rate for a day after today'));
});

test('a fee is added with an id and its log, and shown in the next plan', async () => {
  const [money, , plans] = await costsService();
  const saved = await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS);
  assert.deepEqual([saved.id, saved.payments], ['CO-001', ['PL-1']]);
  assert.deepEqual(saved.log, [
    {
      at: '2026-12-03T14:05',
      by: 'dev-1',
      action: 'cost.add',
      summary: 'cost.add',
      comment: 'from the payments sheet',
    },
  ]);
  assert.deepEqual(
    (await plans.last()).plan.costs?.map((c) => c.id),
    ['CO-001'],
  );
  assert.equal((await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS)).id, 'CO-002');
});

test('an edit keeps the log, and a delete removes it from the plan but not its id', async () => {
  const [money, store, plans] = await costsService();
  const added = await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS);
  const edited = await money.save(
    makeFee({ id: 'CO-001', amount: 350, log: added.log }),
    costChange('cost.edit'),
    OWNERS_RIGHTS,
  );
  assert.deepEqual([edited.amount, edited.log.map((e) => e.action)], [350, ['cost.add', 'cost.edit']]);
  const gone = await money.save(makeFee({ id: 'CO-001', log: edited.log }), costChange('cost.delete'), OWNERS_RIGHTS);
  assert.deepEqual(
    gone.log.map((e) => e.action),
    ['cost.add', 'cost.edit', 'cost.delete'],
  );
  assert.deepEqual([(await plans.last()).plan.costs, await store.ids()], [[], ['CO-001']]);
  assert.equal((await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS)).id, 'CO-002');
});

test('a procurement edited or deleted from the log it was opened with, after another change, is refused', async () => {
  const [money] = await costsService();
  const added = await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS);
  await money.save(makeFee({ id: 'CO-001', amount: 350, log: added.log }), costChange('cost.edit'), OWNERS_RIGHTS);
  const refusal = new ConflictError(
    'This procurement changed since you opened it: 2026-12-03T14:05 dev-1. ' +
      'Reload the page and enter your change again.',
  );
  await assert.rejects(
    money.save(makeFee({ id: 'CO-001', log: added.log }), costChange('cost.edit'), OWNERS_RIGHTS),
    refusal,
  );
  await assert.rejects(
    money.save(makeFee({ id: 'CO-001', log: added.log }), costChange('cost.delete'), OWNERS_RIGHTS),
    refusal,
  );
});

test('a procurement deleted since the window was opened is refused as deleted, not as unknown', async () => {
  const [money] = await costsService();
  const added = await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS);
  await money.save(makeFee({ id: 'CO-001', log: added.log }), costChange('cost.delete'), OWNERS_RIGHTS);
  await assert.rejects(
    money.save(makeFee({ id: 'CO-001', log: added.log }), costChange('cost.edit'), OWNERS_RIGHTS),
    new ConflictError('This procurement was deleted since you opened it. Reload the page.'),
  );
});

test('a deleted procurement is restored with its id and every step of its log, and is in the plan again', async () => {
  const [money, , plans] = await costsService();
  const added = await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS);
  const opened = makeFee({ id: 'CO-001', log: added.log });
  await money.save(opened, costChange('cost.delete'), OWNERS_RIGHTS);
  const back = await money.save(opened, { ...costChange('cost.restore'), comment: '' }, OWNERS_RIGHTS);
  assert.deepEqual(
    [back.id, back.amount, back.payments, back.log.map((e) => e.action)],
    ['CO-001', 300, ['PL-1'], ['cost.add', 'cost.delete', 'cost.restore']],
  );
  assert.deepEqual(
    (await plans.last()).plan.costs?.map((c) => c.id),
    ['CO-001'],
  );
});

test('a procurement restored twice, never deleted, unknown, unnamed or by a stranger is refused', async () => {
  const [money] = await costsService();
  const added = await money.save(makeFee(), costChange('cost.add'), OWNERS_RIGHTS);
  const opened = makeFee({ id: 'CO-001', log: added.log });
  const restore = costChange('cost.restore');
  await assert.rejects(
    money.save(opened, restore, OWNERS_RIGHTS),
    new RefusedError('This procurement was not deleted: there is nothing to restore.'),
  );
  await money.save(opened, costChange('cost.delete'), OWNERS_RIGHTS);
  await assert.rejects(
    money.save(opened, { ...restore, by: 'stranger' }, OWNERS_RIGHTS),
    new RefusedError('who enters it is not a person of the plan'),
  );
  await money.save(opened, restore, OWNERS_RIGHTS);
  await assert.rejects(
    money.save(opened, restore, OWNERS_RIGHTS),
    new RefusedError('This procurement was already restored.'),
  );
  await assert.rejects(money.save(makeFee({ id: 'CO-404' }), restore, OWNERS_RIGHTS), new NotFoundError('CO-404'));
  await assert.rejects(
    money.save(makeFee(), restore, OWNERS_RIGHTS),
    new RefusedError('which procurement: a restore needs its id'),
  );
});

test('a procurement not held cannot be changed, and a bad one says why', async () => {
  const [money] = await costsService();
  await assert.rejects(
    money.save(makeFee({ id: 'CO-404' }), costChange('cost.edit'), OWNERS_RIGHTS),
    new NotFoundError('CO-404'),
  );
  await assert.rejects(
    money.save(makeFee({ payments: ['PL-404'] }), costChange('cost.add'), OWNERS_RIGHTS),
    new RefusedError('no client payment PL-404 in our database'),
  );
});

test('a plan without a procurements store has no procurements', async () => {
  const [, plans] = paymentsService(await loadedPayments());
  assert.equal((await plans.last()).plan.costs, undefined);
});

test('a missing one is named as such in a report', () => {
  assert.equal(new NotFoundError('x').name, 'NotFoundError');
});

test('a procurement is changed, deleted or restored only by one who sees its project, as kept and as sent', async () => {
  const [money] = await costsService();
  const added = await money.save(makeFee({ project: 'acmewebsite' }), costChange('cost.add'), OWNERS_RIGHTS);
  const kept = makeFee({ id: 'CO-001', project: 'acmewebsite', log: added.log });
  const refusal = new OutOfReachError('this procurement stands on may save it');
  const moved = money.save({ ...kept, project: 'elsewhere' }, costChange('cost.edit'), rightsOn(['elsewhere']));
  await assert.rejects(moved, { name: 'RefusedError', message: 'project elsewhere is not on the plan' });
  await assert.rejects(money.save(kept, costChange('cost.delete'), rightsOn(['elsewhere'])), refusal);
  const gone = await money.save(kept, costChange('cost.delete'), rightsOn(['acmewebsite']));
  const restore = { ...costChange('cost.restore'), comment: '' };
  await assert.rejects(money.save({ ...kept, log: gone.log }, restore, rightsOn(['elsewhere'])), refusal);
  assert.deepEqual(
    gone.log.map((entry) => entry.action),
    ['cost.add', 'cost.delete'],
  );
});
