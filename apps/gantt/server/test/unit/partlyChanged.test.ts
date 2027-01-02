// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Money saved by one whose rights are not the same everywhere: the payments, or the procurements, of one project theirs
 * to change and those of another only to see, or money theirs to add and not to change.
 */
import assert from 'node:assert/strict';
import type { CostAction, CostChange, GanttCost, RoleAct, RoleKind, RoleRow } from '@vikha/domain';
import { test } from 'vitest';
import { CostsService } from '../../src/application/costs.ts';
import { PaymentsService } from '../../src/application/money.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { LackingRightError } from '../../src/domain/needs.ts';
import { OWNERS_RIGHTS, type Rights } from '../../src/domain/rights.ts';
import { makePlanSources, receiptChange, termsChange } from '../moneyServices.ts';
import { rightsByEach } from '../rights.ts';
import { CLOCK, loadedPayments, makeFee, MemoryCosts, sourcedTasks } from '../support.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** The website and the app. */
const GROUND = { projects: ['acmewebsite', 'acmeapp'].map((id) => ({ id, team: [] })), people: [] };

/** The rights to see this kind on both projects, and to do these acts too on one of them. */
function changingOn(project: string, kind: RoleKind, acts: readonly RoleAct[]): Rights {
  const row = (more: readonly RoleAct[]): RoleRow => ({ do: ['see', ...more], whose: 'projects' });
  return rightsByEach(
    [
      [{ [kind]: row([]) }, 'all'],
      [{ [kind]: row(acts) }, [project]],
    ],
    GROUND,
  );
}

/** The books over the website and the app, their procurements beside them. */
async function shared(): Promise<{ money: PaymentsService; costs: CostsService }> {
  const [payments, procurements] = [await loadedPayments(), new MemoryCosts()];
  const base = makePlanSources(payments, procurements);
  const moved = sourcedTasks().map((task) => (task.item.key === 'AC-2' ? { ...task, project: 'Acme — App' } : task));
  const plans = new PlanService({ ...base, tasks: { ...base.tasks, tasks: () => Promise.resolve(moved) } });
  const books = { payments, plans, clock: CLOCK };
  return { money: new PaymentsService(books), costs: new CostsService(procurements, { ...books, team: base.team }) };
}

test('a payment is moved only by one who changes the payments of both projects', async () => {
  const { money } = await shared();
  const move = (rights: Rights): ReturnType<PaymentsService['change']> =>
    money.change({ id: 'PL-1', seen: 0, ...saverOf(rights) }, { terms: { project: 'acmeapp' } }, termsChange());
  await assert.rejects(move(changingOn('acmeapp', 'payments', ['change'])), LackingRightError);
  await assert.rejects(move(changingOn('acmewebsite', 'payments', ['change'])), LackingRightError);
  assert.equal((await move(OWNERS_RIGHTS)).project, 'acmeapp');
});

test('a procurement is moved only by one who changes the procurements of both projects', async () => {
  const { costs } = await shared();
  const line = { action: 'cost.add', by: 'dev-1', comment: 'a seat', summary: 'Added' } as const;
  const kept = await costs.save(makeFee({ project: 'acmewebsite', payments: [] }), line, BY_ITSELF);
  const move = (rights: Rights): Promise<GanttCost> =>
    costs.save({ ...kept, project: 'acmeapp' }, { ...line, action: 'cost.edit' }, saverOf(rights));
  await assert.rejects(move(changingOn('acmeapp', 'costs', ['change'])), LackingRightError);
  await assert.rejects(move(changingOn('acmewebsite', 'costs', ['change'])), LackingRightError);
  assert.equal((await move(OWNERS_RIGHTS)).project, 'acmeapp');
});

test('one who adds money and changes none adds a receipt, and not beside another the same save changes', async () => {
  const { money } = await shared();
  const receipt = { date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' } as const;
  const more = { ...receipt, amount: 5 };
  const rights = changingOn('acmewebsite', 'payments', ['create']);
  const add = (...received: readonly (typeof more | typeof receipt)[]): ReturnType<PaymentsService['save']> =>
    money.save({ id: 'PL-1', seen: 0, ...saverOf(rights) }, received, receiptChange('receipt.add'));
  await assert.rejects(add({ ...receipt, amount: 1 }, more), LackingRightError);
  assert.deepEqual((await add(receipt, more)).received.map(({ amount }) => amount).sort(), [1000, 5]);
});

test('a procurement brought back is entered: the right to create asks for it, the right to change does not', async () => {
  const { costs } = await shared();
  const tool = makeFee({ project: 'acmewebsite', payments: [] });
  const change = (action: CostAction): CostChange => ({ action, by: 'dev-1', comment: 'agreed', summary: action });
  const made = await costs.save(tool, change('cost.add'), BY_ITSELF);
  await costs.save(made, change('cost.delete'), BY_ITSELF);
  const back = (act: RoleAct): ReturnType<CostsService['save']> =>
    costs.save(made, change('cost.restore'), saverOf(changingOn('acmewebsite', 'costs', [act])));
  await assert.rejects(back('change'), LackingRightError);
  assert.equal((await back('create')).log.length, 3);
});

test('a receipt brought back is entered: the right to create asks for it, the right to change does not', async () => {
  const { money } = await shared();
  const held = { date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' } as const;
  await money.save({ id: 'PL-1', seen: 0, ...BY_ITSELF }, [], receiptChange('receipt.delete'));
  const back = (act: RoleAct): ReturnType<PaymentsService['save']> => {
    const rights = changingOn('acmewebsite', 'payments', [act]);
    return money.save({ id: 'PL-1', seen: 0, ...saverOf(rights) }, [held], receiptChange('receipt.restore'));
  };
  await assert.rejects(back('change'), LackingRightError);
  assert.deepEqual(
    (await back('create')).received.map(({ amount }) => amount),
    [1000],
  );
});
