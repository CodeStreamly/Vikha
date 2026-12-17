// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's money endpoints (`apps/gantt/server/src/interface/money.ts`) as the page's PaymentsStore and CostsStore.
 */
import type { GanttCost, GanttPayment, IsoDate } from '@vikha/domain';
import type {
  CostChange,
  PaymentChange,
  GanttCost as WindowCost,
  GanttPayment as WindowPayment,
} from '../../../design-system/index.d.ts';
import type { CostsStore, PaymentsStore } from '../application/ports.ts';
import { answered, jsonRequest, type Fetch } from './serverAnswer.ts';

interface Saved {
  payment: GanttPayment;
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
 * The money endpoints over HTTP, as the stores of payments and of procurements.
 *
 * @remarks
 * `POST /api/payments/<id>` keeps the receipts with the change over the log's length the payment was opened with, `GET /api/rates` gives the NBU rate of a day, and
 * `POST /api/costs` keeps a whole procurement with the change.
 */
export function httpPayments(fetchFn: Fetch<'GET' | 'POST'>): PaymentsStore & CostsStore {
  return {
    save: async (payment: WindowPayment, change: PaymentChange) =>
      (
        await answered(
          await fetchFn(
            `/api/payments/${encodeURIComponent(payment.id)}`,
            jsonRequest('POST', { payment: { received: payment.received }, seen: payment.log?.length ?? 0, change }),
          ),
          hasPayment,
        )
      ).payment,
    rate: async (date: IsoDate, currency: string) =>
      (
        await answered(
          await fetchFn(`/api/rates?date=${encodeURIComponent(date)}&currency=${encodeURIComponent(currency)}`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
          }),
          hasRate,
        )
      ).rate,
    keep: async (cost: WindowCost, change: CostChange) =>
      (await answered(await fetchFn('/api/costs', jsonRequest('POST', { cost, change })), hasCost)).cost,
  };
}
