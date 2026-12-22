// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The money use cases over the fixtures' plan, shared by the tests of saving and of restoring receipts.
 */
import type { GanttReceipt, PaymentAction, PaymentChange } from '@vikha/domain';
import { PaymentsService } from '../src/application/money.ts';
import type { CostsStore } from '../src/application/ports.ts';
import { PlanService, type PlanSources } from '../src/application/refresh.ts';
import { receiptShown } from '../src/domain/stored.ts';
import type { MemoryPayments } from './support.ts';
import { CLOCK, loadedPayments, sourcedTasks, team } from './support.ts';

/** The sources of the fixtures' plan over these payments, and procurements when given. */
export function makePlanSources(payments: MemoryPayments, costs: CostsStore | null = null): PlanSources {
  const tasks = {
    pull: () => Promise.resolve(),
    tasks: () => Promise.resolve(sourcedTasks()),
    pulledAt: () => Promise.resolve('2026-12-03T19:40'),
  };
  return { tasks, team: { read: () => Promise.resolve(team()) }, payments, clock: CLOCK, costs };
}

/** The payments service and its plans over this store. */
export function paymentsService(store: MemoryPayments): readonly [PaymentsService, PlanService] {
  const plans = new PlanService(makePlanSources(store));
  return [new PaymentsService({ payments: store, plans, clock: CLOCK }), plans];
}

/** A change by dev-1 to the first payment's receipts; a restore comes with no comment, as the page's «Undo» sends it. */
export function receiptChange(action: PaymentAction, by = 'dev-1'): PaymentChange {
  const comment = action === 'receipt.restore' ? '' : 'sent twice by the bank';
  return { action, by, comment, summary: action };
}

/** The receipts service over the fixtures' payments, the store, and the first payment's receipts before its delete. */
export async function deletedReceipt(): Promise<readonly [PaymentsService, MemoryPayments, GanttReceipt[]]> {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  const before = (await store.get('PL-1'))?.received.map(receiptShown) ?? [];
  await money.save({ id: 'PL-1', seen: 0, projects: 'all' }, [], receiptChange('receipt.delete'));
  return [money, store, before];
}
