// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's money endpoints (`apps/gantt/server/src/interface/money.ts`) as the page's PaymentsStore and CostsStore.
 */
import type { GanttCost, IsoDate } from '@vikha/domain';
import type {
  CostChange,
  PaymentChange,
  GanttCost as WindowCost,
  GanttPayment as WindowPayment,
} from '../../../design-system/index.d.ts';
import type { CostsStore, PaymentsStore } from '../application/ports.ts';
import { answered, jsonRequest, type Fetch, readRequest } from './serverAnswer.ts';

interface Saved {
  payment: WindowPayment;
  error?: string;
}

interface Rate {
  rate: number | null;
  error?: string;
}

interface Kept {
  cost: GanttCost;
  error?: string;
}

const hasCost = (answer: Partial<Kept>): answer is Kept => answer.cost !== undefined;
const hasPayment = (answer: Partial<Saved>): answer is Saved => answer.payment !== undefined;
const hasRate = (answer: Partial<Rate>): answer is Rate => answer.rate !== undefined;

/**
 * What a save of the payment sends beside its version and the change, by the change's action.
 *
 * @remarks
 * A restore names only the line to go back before: the window hands back the payment with that line's `before` over
 * it, whose `step` is the line's place in the history, and the server puts back the values it kept itself. The window
 * that assigns a payment hands back the name to remember, the one the payment is filed under (null: none): only that
 * it is to be remembered is sent. That the money has not come, or that taken back, is all in the change.
 */
function changedOf(
  payment: WindowPayment & { step?: number; formerName?: string | null },
  { action }: PaymentChange,
): Record<string, unknown> {
  if (action.startsWith('receipt.')) return { payment: { received: payment.received } };
  if (action === 'payment.restore') return { step: payment.step };
  if (action === 'payment.notCome' || action === 'payment.unsaid') return {};
  const { project, title, amount, currency, dueByContract, termsDays } = payment;
  const terms = { payment: { project, title, amount, currency, dueByContract, termsDays } };
  const isRemembered = action === 'payment.assign' && (payment.formerName ?? null) !== null;
  return isRemembered ? { ...terms, remember: true } : terms;
}

/**
 * The money endpoints over HTTP, as the stores of payments and of procurements.
 *
 * @remarks
 * `POST /api/payments/<id>` keeps the receipts or the payment's own terms with the change, over
 * the log's length the payment was opened with, `GET /api/rates` gives the NBU rate of a day, and
 * `POST /api/costs` keeps a whole procurement with the change.
 */
export function httpPayments(fetchFn: Fetch<'GET' | 'POST'>): PaymentsStore & CostsStore {
  return {
    save: async (payment: WindowPayment, change: PaymentChange) =>
      (
        await answered(
          await fetchFn(
            `/api/payments/${encodeURIComponent(payment.id)}`,
            jsonRequest('POST', { ...changedOf(payment, change), seen: payment.log?.length ?? 0, change }),
          ),
          hasPayment,
        )
      ).payment,
    rate: async (date: IsoDate, currency: string) =>
      (
        await answered(
          await fetchFn(
            `/api/rates?date=${encodeURIComponent(date)}&currency=${encodeURIComponent(currency)}`,
            readRequest('GET'),
          ),
          hasRate,
        )
      ).rate,
    keep: async (cost: WindowCost, change: CostChange) =>
      (await answered(await fetchFn('/api/costs', jsonRequest('POST', { cost, change })), hasCost)).cost,
  };
}
