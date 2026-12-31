// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's money endpoints (`apps/gantt/server/src/interface/`: `paymentRoutes.ts`, `money.ts`) as the page's PaymentsStore and CostsStore.
 */
import type { GanttCost, IsoDate } from '@vikha/domain';
import type {
  CostChange,
  PaymentChange,
  PaymentLogEntry,
  GanttCost as WindowCost,
  GanttPayment as WindowPayment,
} from '../../../design-system/index.d.ts';
import type { CostsStore, PaymentsStore } from '../application/ports.ts';
import { paymentOf, type WirePayment } from './paymentAnswer.ts';
import { answered, holds, jsonRequest, type Fetch, readRequest } from './serverAnswer.ts';

interface Saved {
  payment: WirePayment;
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

/** A payment as a window hands it over: a restore's with the place of its line, an assignment's with a name to remember. */
type Handed = WindowPayment & { readonly step?: number; readonly formerName?: string | null };

/** What the payment says of itself but its days to pay, what it leaves open said as such; of a question its words alone. */
function termsOf(payment: WindowPayment): Record<string, unknown> {
  const { project, title, amount, amountWhy = null, awaitedSince = null, currency, dueByContract } = payment;
  const on = payment.question?.on ?? null;
  const open = { amountWhy, awaitedSince, question: on === null ? null : { on } };
  return { project, title, amount, ...open, currency, dueByContract };
}

/**
 * The place of the line a restore goes back before.
 *
 * @remarks
 * A line that only answered the payment's question holds that question and no place, so it is found by the question it
 * gives back: the last such line of the history.
 */
function stepOf({ step, question, log = [] }: Handed): number {
  if (step !== undefined) return step;
  const isAnswer = ({ before }: PaymentLogEntry): boolean =>
    before !== undefined &&
    !('step' in before) &&
    before.question?.on === question?.on &&
    before.question?.at === question?.at;
  return log.map(isAnswer).lastIndexOf(true);
}

/** What the changes that carry more than themselves send of the payment. */
const SENT: Partial<Record<PaymentChange['action'], (payment: Handed) => Record<string, unknown>>> = {
  'payment.add': (payment) => ({ payment: termsOf(payment) }),
  'payment.restore': (payment) => ({ step: stepOf(payment) }),
  'payment.out': ({ out }) => ({ payment: { out: { kind: out?.kind } } }),
  'payment.back': () => ({}),
  'payment.notCome': () => ({}),
  'payment.unsaid': () => ({}),
};

/**
 * What a save of the payment sends beside its version and the change, by the change's action.
 *
 * @remarks
 * A restore names only the line to go back before: the window hands back the payment with that line's `before` over
 * it, whose `step` is the line's place in the history, and the server puts back the values it kept itself. The window
 * that assigns a payment hands back the name to remember, the one the payment is filed under (null: none): only that
 * it is to be remembered is sent. Why a payment is taken out is the change's comment. That the money has not come, that
 * taken back, or the payment put back, is all in the change.
 */
function changedOf(payment: Handed, { action }: PaymentChange): Record<string, unknown> {
  if (action.startsWith('receipt.')) return { payment: { received: payment.received } };
  const sent = SENT[action];
  if (sent !== undefined) return sent(payment);
  const terms = { payment: { ...termsOf(payment), termsDays: payment.termsDays } };
  const isRemembered = action === 'payment.assign' && (payment.formerName ?? null) !== null;
  return isRemembered ? { ...terms, remember: true } : terms;
}

/** Where a save of the payment goes and what it says: one added has neither an id nor a version yet. */
function requestOf(payment: WindowPayment, change: PaymentChange): readonly [string, Record<string, unknown>] {
  const changed = changedOf(payment, change);
  if (change.action === 'payment.add') return ['/api/payments', { ...changed, change }];
  const seen = payment.log?.length ?? 0;
  return [`/api/payments/${encodeURIComponent(payment.id)}`, { ...changed, seen, change }];
}

/**
 * The money endpoints over HTTP, as the stores of payments and of procurements.
 *
 * @remarks
 * `POST /api/payments` keeps a payment added; `POST /api/payments/<id>` keeps the receipts, the payment's own terms,
 * that it is taken out or put back, with the change, over the log's length the payment was opened with; `GET /api/rates`
 * gives the NBU rate of a day, and `POST /api/costs` keeps a whole procurement with the change.
 */
export function httpPayments(fetchFn: Fetch<'GET' | 'POST'>): PaymentsStore & CostsStore {
  return {
    save: async (payment: WindowPayment, change: PaymentChange) => {
      const [path, body] = requestOf(payment, change);
      const saved = await answered(await fetchFn(path, jsonRequest('POST', body)), holds<Saved>('payment'));
      return paymentOf(saved.payment);
    },
    rate: async (date: IsoDate, currency: string) =>
      (
        await answered(
          await fetchFn(
            `/api/rates?date=${encodeURIComponent(date)}&currency=${encodeURIComponent(currency)}`,
            readRequest('GET'),
          ),
          holds<Rate>('rate'),
        )
      ).rate,
    keep: async (cost: WindowCost, change: CostChange) =>
      (await answered(await fetchFn('/api/costs', jsonRequest('POST', { cost, change })), holds<Kept>('cost'))).cost,
  };
}
