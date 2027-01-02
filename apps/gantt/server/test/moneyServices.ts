// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The money use cases over the fixtures' plan, shared by the tests of receipts and of a payment's own terms.
 */
import type { GanttReceipt, PaymentTerms, ReceiptAction, ReceiptChange, TermsAction, TermsChange } from '@vikha/domain';
import { PaymentsService } from '../src/application/money.ts';
import type { CostsStore } from '../src/application/ports.ts';
import type { PlanSources } from '../src/application/planSources.ts';
import { PlanService } from '../src/application/refresh.ts';
import { receiptShown } from '../src/domain/stored.ts';
import type { MemoryPayments } from './support.ts';
import { CLOCK, loadedPayments, sourcedTasks, team } from './support.ts';
import { BY_ITSELF } from '../src/application/author.ts';

/** The sources of the fixtures' plan over these payments, and procurements when given. */
export function makePlanSources(payments: MemoryPayments, costs: CostsStore | null = null): PlanSources {
  const tasks = {
    pull: () => Promise.resolve(),
    tasks: () => Promise.resolve(sourcedTasks()),
    pulledAt: () => Promise.resolve('2026-12-03T19:40'),
    pullState: () => Promise.resolve(null),
  };
  const reporter = { report: () => undefined };
  return { tasks, team: { read: () => Promise.resolve(team()) }, payments, clock: CLOCK, costs, reporter };
}

/** The payments service and its plans over this store. */
export function paymentsService(store: MemoryPayments): readonly [PaymentsService, PlanService] {
  const plans = new PlanService(makePlanSources(store));
  return [new PaymentsService({ payments: store, plans, clock: CLOCK }), plans];
}

/** The payments service over this store, on a plan where a task of no epic is of a second project, Lumen Works. */
export function twoProjects(store: MemoryPayments): PaymentsService {
  const tasks = sourcedTasks().map((task) => (task.item.key === 'AC-6' ? { ...task, project: 'Lumen Works' } : task));
  const sources = makePlanSources(store);
  const plans = new PlanService({ ...sources, tasks: { ...sources.tasks, tasks: () => Promise.resolve(tasks) } });
  return new PaymentsService({ payments: store, plans, clock: CLOCK });
}

/** Every term of the first payment but its currency changed: moved to Lumen Works, with no agreed date. */
export function makeNewTerms(over: Partial<PaymentTerms> = {}): Partial<PaymentTerms> {
  const named = { project: 'lumenworks', title: 'Launch, part 1' };
  return { ...named, amount: 900, dueByContract: null, termsDays: 14, ...over };
}

/** A change of a payment's terms by pm-1 with its reason; any of it may be given. */
export function termsChange(action: TermsAction = 'payment.edit', over: Partial<TermsChange> = {}): TermsChange {
  return { action, by: 'pm-1', comment: 'annex 2 signed', summary: 'told by the page', ...over };
}

/** A change by dev-1 to the first payment's receipts; a restore comes with no comment, as the page's «Undo» sends it. */
export function receiptChange(action: ReceiptAction, by = 'dev-1'): ReceiptChange {
  const comment = action === 'receipt.restore' ? '' : 'sent twice by the bank';
  return { action, by, comment, summary: action };
}

/** The receipts service over the fixtures' payments, the store, and the first payment's receipts before its delete. */
export async function deletedReceipt(): Promise<readonly [PaymentsService, MemoryPayments, GanttReceipt[]]> {
  const store = await loadedPayments();
  const [money] = paymentsService(store);
  const before = (await store.get('PL-1'))?.received.map(receiptShown) ?? [];
  await money.save({ id: 'PL-1', seen: 0, ...BY_ITSELF }, [], receiptChange('receipt.delete'));
  return [money, store, before];
}
