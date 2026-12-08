/**
 * The local server's money endpoints (POST /api/payments/<id>, GET /api/rates, POST /api/costs;
 * apps/gantt/gantt/interface/http.py) as the page's PaymentsStore and CostsStore.
 * @module
 */
import type { CostChange, GanttCost, GanttPayment, IsoDate, PaymentChange } from '../../../design-system/index.d.ts';
import type { CostsStore, PaymentsStore } from '../application/ports.ts';
import { answered, jsonRequest } from './serverAnswer.ts';
import type { Reply } from './serverAnswer.ts';

type Fetch = (
  input: string,
  init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string },
) => Promise<Reply>;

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

/** POST /api/payments/<id> with the receipts and the change; GET /api/rates for the NBU rate of a day; POST /api/costs
 * with a whole procurement and the change. */
export function httpPayments(fetchFn: Fetch): PaymentsStore & CostsStore {
  return {
    save: async (payment: GanttPayment, change: PaymentChange) =>
      (
        await answered(
          await fetchFn(
            `/api/payments/${encodeURIComponent(payment.id)}`,
            jsonRequest('POST', { payment: { received: payment.received }, change }),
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
    keep: async (cost: GanttCost, change: CostChange) =>
      (await answered(await fetchFn('/api/costs', jsonRequest('POST', { cost, change })), hasCost)).cost,
  };
}
