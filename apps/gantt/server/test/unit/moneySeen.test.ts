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
import { PaymentsService, type Books, NotFoundError } from '../../src/application/money.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { makeLogEntry } from '../factories.ts';
import { makePlanSources, receiptChange } from '../moneyServices.ts';
import { CLOCK, loadedPayments, makeFee, MemoryCosts, sourcedTasks, teamFile } from '../support.ts';
import { OWNERS_RIGHTS, type Rights } from '../../src/domain/rights.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { OutOfReachError } from '../../src/domain/seen.ts';
import { placesOfCost } from '../../src/domain/seenMoney.ts';
import { rightsByEach, rightsOn } from '../rights.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** The one project the person sees. */
const WEBSITE = rightsOn(['acmewebsite']);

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

/** The answer to one who does not see the procurements of every project the fee stands on: there is none. */
const NOT_THERE = new NotFoundError('CO-001');

/** The procurements with a fee of the website for these payments, and the fee. */
async function sharedFee(payments: string[]): Promise<readonly [CostsService, MemoryCosts, GanttCost]> {
  const [books, store] = await sharedBooks();
  const costs = new CostsService(store, { ...books, team: teamFile() });
  const fee = makeFee({ project: 'acmewebsite', payments });
  return [costs, store, await costs.save(fee, costChange('cost.add'), BY_ITSELF)];
}

/** The milestone of the first payment as a save by one seeing these projects answers it. */
async function milestoneAnswered(rights: Rights): Promise<string | null> {
  const money = new PaymentsService((await sharedBooks())[0]);
  return (await money.save({ id: 'PL-1', seen: 0, ...saverOf(rights) }, [], receiptChange('receipt.delete'))).epic;
}

test('a receipt saved answers the payment with a milestone of another project left out', async () => {
  assert.deepEqual([await milestoneAnswered(WEBSITE), await milestoneAnswered(OWNERS_RIGHTS)], [null, 'AC-2']);
});

test.each(['PL-2', 'PL-3'])(
  'a fee paid for a payment of the website and for %s, whose procurements one limited to it does not see, is not there for them',
  async (unseen) => {
    const [costs, store, fee] = await sharedFee(['PL-1', unseen]);
    const before = await store.get('CO-001');
    const sent = { ...fee, amount: 900, payments: ['PL-1'] };
    await assert.rejects(costs.save(sent, costChange('cost.edit'), saverOf(WEBSITE)), NOT_THERE);
    assert.deepEqual([await store.get('CO-001'), before?.payments], [before, ['PL-1', unseen]]);
  },
);

test('a fee that stands on another project too is not deleted by one who does not see it: it is kept as it was', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2']);
  const before = await store.get('CO-001');
  await assert.rejects(
    costs.save({ ...fee, payments: ['PL-1'] }, costChange('cost.delete'), saverOf(WEBSITE)),
    NOT_THERE,
  );
  assert.deepEqual([await store.get('CO-001'), await store.deleted('CO-001')], [before, null]);
});

test('a deleted fee that stood on another project too is not restored by one who does not see it: it stays deleted', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2']);
  await costs.save(fee, costChange('cost.delete'), BY_ITSELF);
  const gone = await store.deleted('CO-001');
  await assert.rejects(costs.save(fee, costChange('cost.restore'), saverOf(WEBSITE)), NOT_THERE);
  assert.deepEqual([await store.get('CO-001'), await store.deleted('CO-001')], [null, gone]);
});

test('a fee that stands only on the project a person sees is theirs to change, delete and restore', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1']);
  const edited = await costs.save({ ...fee, amount: 900 }, costChange('cost.edit'), saverOf(WEBSITE));
  const gone = await costs.save(edited, costChange('cost.delete'), saverOf(WEBSITE));
  const back = await costs.save(edited, costChange('cost.restore'), saverOf(WEBSITE));
  assert.deepEqual(
    [edited.amount, gone.log.length, back.amount, back.payments, (await store.get('CO-001'))?.payments],
    [900, 3, 900, ['PL-1'], ['PL-1']],
  );
});

test('a fee of several projects is changed by one who sees every project, and stays paid for all its payments', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2']);
  const edited = await costs.save({ ...fee, amount: 900 }, costChange('cost.edit'), BY_ITSELF);
  assert.deepEqual(
    [edited.amount, edited.payments, (await store.get('CO-001'))?.payments],
    [900, ['PL-1', 'PL-2'], ['PL-1', 'PL-2']],
  );
});

test('a fee edited by one who sees every payment names those sent alone; one made a tool names none', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2', 'PL-3', 'PL-5']);
  const edited = await costs.save({ ...fee, payments: ['PL-1'] }, costChange('cost.edit'), BY_ITSELF);
  const { payments: named, ...rest } = edited;
  const kept = (await store.get('CO-001'))?.payments;
  await costs.save({ ...rest, kind: 'tool' }, costChange('cost.edit'), saverOf(WEBSITE));
  assert.deepEqual([named, kept, (await store.get('CO-001'))?.payments], [['PL-1'], ['PL-1'], undefined]);
});

test('a procurement’s history tells its words to one who sees every project, to anyone else only who and when', async () => {
  const [costs, , fee] = await sharedFee(['PL-1']);
  const edited = await costs.save(fee, MOVED, saverOf(WEBSITE));
  const whole = await costs.save(edited, costChange('cost.edit'), BY_ITSELF);
  const line = { at: CLOCK.minute(), summary: 'Procurement changed', closed: true } as const;
  assert.deepEqual(
    [edited.log, whole.log.map(({ summary, comment }) => [summary, comment])],
    [
      [makeLogEntry('cost.add', line), makeLogEntry('cost.edit', line)],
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
  const costs = new CostsService(store, { ...books, team: teamFile() });
  const kept = await costs.save(makeFee({ project: 'acmeapp', payments: [] }), costChange('cost.add'), BY_ITSELF);
  const before = await store.get('CO-001');
  await assert.rejects(
    costs.save({ ...kept, project: 'acmewebsite' }, costChange('cost.edit'), saverOf(WEBSITE)),
    NOT_THERE,
  );
  assert.deepEqual([await store.get('CO-001'), before?.project], [before, 'acmeapp']);
});

/** The website and the app, nobody on either. */
const BOTH = { projects: ['acmewebsite', 'acmeapp'].map((id) => ({ id, team: [] })), people: [] };

/** The rights over every procurement and every project, and over the payments of the website alone. */
function buyerOf(payments: readonly string[]): Rights {
  const all = { do: ['see', 'create', 'change'], whose: 'projects' } as const;
  return rightsByEach(
    [
      [{ costs: all }, 'all'],
      [{ payments: all }, [...payments]],
    ],
    BOTH,
  );
}

test('a change of a fee is told in its words to who sees every payment, to anyone else as one with no words', async () => {
  const [costs, , fee] = await sharedFee(['PL-1']);
  const summary = 'client payments: Acme · Milestone 1 → Acme · Milestone 2';
  const edited = await costs.save(fee, { ...costChange('cost.edit'), summary }, saverOf(buyerOf(['acmewebsite'])));
  const whole = await costs.save(edited, costChange('cost.edit'), BY_ITSELF);
  assert.deepEqual(
    [edited.log, whole.log].map((log) => log.map(({ summary: words, comment, closed }) => [words, comment, closed])),
    [
      [
        ['cost.add', 'paid together', undefined],
        ['Procurement changed', '', true],
      ],
      [
        ['cost.add', 'paid together', undefined],
        [summary, 'paid together', undefined],
        ['cost.edit', 'paid together', undefined],
      ],
    ],
  );
});

test('a change of a tool has no words either where some payments are closed: it may have been a fee then', async () => {
  const [books, store] = await sharedBooks();
  const costs = new CostsService(store, { ...books, team: teamFile() });
  const { payments: none, ...tool } = makeFee({ project: 'acmewebsite', kind: 'tool', payments: [] });
  const made = await costs.save(tool, costChange('cost.add'), BY_ITSELF);
  const { log } = await costs.save(made, costChange('cost.edit'), saverOf(buyerOf(['acmewebsite'])));
  assert.deepEqual([none, log.map(({ summary }) => summary)], [[], ['cost.add', 'Procurement changed']]);
});

/** The save of a procurement of the app as given to this owner, by one with these rights, once it was kept as this one's. */
async function givenTo(owner: string, rights: Rights, was: string | null = null): Promise<string | null> {
  const [books, store] = await sharedBooks();
  const costs = new CostsService(store, { ...books, team: teamFile() });
  const ofApp = makeFee({ project: 'acmeapp', payments: [] });
  const made = await costs.save(ofApp, costChange('cost.add'), BY_ITSELF);
  const held = await store.get('CO-001');
  assert.ok(held !== null);
  store.stored.set('CO-001', { ...held, owner: was });
  return (await costs.save({ ...made, owner }, costChange('cost.edit'), saverOf(rights))).owner;
}

test('a procurement is given only to somebody its person sees, another refused as one who is not there', async () => {
  const app = rightsOn(['acmeapp']);
  const notThere = (owner: string): RefusedError => new RefusedError(`owner ${owner} is not on the plan`);
  await assert.rejects(givenTo('pm-1', app), notThere('pm-1'));
  await assert.rejects(givenTo('nobody', app), notThere('nobody'));
  assert.deepEqual([await givenTo('dev-1', app), await givenTo('pm-1', OWNERS_RIGHTS)], ['dev-1', 'pm-1']);
});

test('a procurement stays with whom it was, though the plan has them no more', async () => {
  assert.equal(await givenTo('qa-1', rightsOn(['acmeapp']), 'qa-1'), 'qa-1');
  await assert.rejects(givenTo('qa-1', OWNERS_RIGHTS), RefusedError);
});

test('a fee for a payment of a project whose procurements are closed is not kept by one who sees that payment', async () => {
  const [books, store] = await sharedBooks();
  const costs = new CostsService(store, { ...books, team: teamFile() });
  const all = { do: ['see', 'create', 'change'], whose: 'projects' } as const;
  const rights = rightsByEach(
    [
      [{ costs: all }, ['acmewebsite']],
      [{ payments: all }, 'all'],
    ],
    BOTH,
  );
  const fee = makeFee({ project: 'acmewebsite', payments: ['PL-2'] });
  await assert.rejects(costs.save(fee, costChange('cost.add'), saverOf(rights)), OutOfReachError);
  assert.equal(await store.get('CO-001'), null);
});

test('a fee kept for a payment its person does not see is not changed by them, though they see every procurement', async () => {
  const [costs, store, fee] = await sharedFee(['PL-1', 'PL-2']);
  const before = await store.get('CO-001');
  const sent = { ...fee, payments: ['PL-1'], amount: 900 };
  await assert.rejects(costs.save(sent, costChange('cost.edit'), saverOf(buyerOf(['acmewebsite']))), OutOfReachError);
  assert.deepEqual(await store.get('CO-001'), before);
});

test('a procurement stands on its own project, and with no payment on no other', () => {
  assert.deepEqual(placesOfCost({ project: 'site' }, new Map([['PL-1', 'app']])), ['site']);
});
