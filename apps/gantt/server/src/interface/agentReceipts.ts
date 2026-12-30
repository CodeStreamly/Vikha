// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the money received on a payment: a receipt recorded, mended, removed and brought back, by the use
 * case and the rules of the page's form.
 *
 * @remarks
 * A receipt has no id, so an agent names it by what `read_payments` says of it. What was sent is laid over the payment
 * as the plan holds it then.
 *
 * @security every save - only on a payment the person the agent acts for sees
 */
import type { GanttPayment, GanttReceipt, ReceiptAction } from '@vikha/domain';
import { z } from 'zod';
import { OF_PAYMENTS } from '../domain/needs.ts';
import { REPORTING, RefusedError } from '../domain/recording.ts';
import type { Caller } from './agentAnswers.ts';
import { found, WHICH, type Found } from './agentPayments.ts';
import type { Registering } from './agentPlaces.ts';
import { AUTHOR, signed, type Signing } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import type { Services } from './services.ts';

/** The day, the amount and the rate of a receipt. */
const [DAY, AMOUNT, RATE] = [
  z.iso.date().describe('The day the money came'),
  z.number().positive(),
  z.number().positive(),
];

/** A receipt to record: on which payment, when, how much, and at what rate when the payment is not in dollars. */
export const RECEIPT = z.object({
  ...{ payment: WHICH, date: DAY, amount: AMOUNT, ...AUTHOR },
  invoice: z.string().min(1).max(200).optional().describe('The id of one of the payment’s invoices (read_payments)'),
  rate: RATE.optional().describe('Dollars per unit; the NBU rate of the day when left out'),
});

/** What an agent sends to record money received. */
export type AgentReceipt = z.infer<typeof RECEIPT>;

/** Which receipt is meant. */
const MEANT = z
  .strictObject({
    ...{ date: z.iso.date(), amount: z.number() },
    invoice: z.string().exactOptional().describe('Its invoice, needed when two receipts are of one day and amount'),
  })
  .describe('The receipt as read_payments gives it now: its day and its amount');

/** A receipt as an agent names it. */
type Meant = z.infer<typeof MEANT>;

/** A receipt to remove. */
const REMOVE = z.strictObject({ payment: WHICH, receipt: MEANT, ...AUTHOR });

/** A receipt to mend. */
const MEND = REMOVE.extend({
  ...{ date: DAY.exactOptional(), amount: AMOUNT.exactOptional() },
  invoice: z.string().nullable().exactOptional().describe('The invoice it is on; null: none'),
  rate: RATE.exactOptional().describe(
    'Dollars per unit; left out: as it was, and for a day changed the NBU rate of that day',
  ),
});

/** A payment whose last removed receipt is brought back. */
const RESTORE = z.strictObject({ payment: WHICH, ...AUTHOR });

/** The receipt as kept: in dollars as sent, else at the rate given or the NBU's of the day. */
async function receiptOf(services: Services, sent: AgentReceipt, currency: string): Promise<GanttReceipt> {
  const invoice = sent.invoice === undefined ? {} : { invoice: sent.invoice };
  const base = { date: sent.date, amount: sent.amount, ...invoice };
  if (currency === REPORTING) return base;
  if (sent.rate !== undefined) return { ...base, rate: sent.rate, rateSource: 'manual' };
  return { ...base, rate: await services.rates.usdPer(sent.date, currency), rateSource: 'nbu' };
}

/** The receipt meant among the payment's, and the others. */
function pickedOut(
  received: readonly GanttReceipt[],
  { date, amount, invoice }: Meant,
): { readonly held: GanttReceipt; readonly others: readonly GanttReceipt[] } {
  const isMeant = (one: GanttReceipt): boolean =>
    one.date === date && one.amount === amount && (invoice === undefined || one.invoice === invoice);
  const alike = received.filter(isMeant);
  const [held] = alike;
  if (held === undefined) throw new RefusedError(`No receipt of ${String(amount)} on ${date} on this payment`);
  if (new Set(alike.map((one) => JSON.stringify(one))).size > 1) {
    throw new RefusedError(`Two receipts of ${String(amount)} on ${date}: name the invoice of the one meant`);
  }
  return { held, others: received.toSpliced(received.indexOf(held), 1) };
}

/** The receipt with these fields in place of its own, at the rate said, or at the NBU's of a day changed. */
async function mended(
  services: Services,
  held: GanttReceipt,
  { rate, currency, ...said }: Partial<GanttReceipt> & { readonly currency: string },
): Promise<GanttReceipt> {
  const receipt = { ...held, ...said };
  if (currency === REPORTING) return receipt;
  if (rate !== undefined) return { ...receipt, rate, rateSource: 'manual' };
  if (receipt.date === held.date || held.rateSource !== 'nbu') return receipt;
  return { ...receipt, rate: await services.rates.usdPer(receipt.date, currency) };
}

/** What becomes of a payment's receipts: the one it is about, what is done to it, and those kept then. */
interface Receipts {
  readonly action: ReceiptAction;
  readonly said: string;
  readonly receipt: GanttReceipt;
  readonly received: readonly GanttReceipt[];
}

/** Keep the payment's receipts, the history saying which one an agent changed and how. */
async function keptReceipts(
  services: Services,
  { payment, opened }: Found,
  { action, said, receipt, received, caller, ...sent }: Receipts & Signing,
): Promise<{ readonly payment: GanttPayment }> {
  const change = await signed(services, caller, { action, ...sent });
  const summary = `${said} ${String(receipt.amount)} ${payment.currency} on ${receipt.date}`;
  return { payment: await services.money.save(opened, received, { ...change, summary }) };
}

/** One step on a receipt already there: the words of the history, and what the payment's receipts are after it. */
interface Step extends Pick<Receipts, 'action' | 'said'> {
  readonly after: (held: GanttReceipt, others: readonly GanttReceipt[], currency: string) => Promise<GanttReceipt[]>;
}

/** Take the step on the receipt an agent means. */
async function onReceipt(
  services: Services,
  { payment: id, receipt: meant, ...why }: { readonly payment: string; readonly receipt: Meant } & Signing,
  { after, ...words }: Step,
): Promise<{ readonly payment: GanttPayment }> {
  const held = await found(services, id, why.caller);
  const { payment } = held;
  const { held: receipt, others } = pickedOut(payment.received, meant);
  const received = await after(receipt, others, payment.currency);
  return keptReceipts(services, held, { ...words, receipt, received, ...why });
}

/** Record money received: the payment's receipts as they are, with this one added. */
async function recorded(services: Services, sent: AgentReceipt, caller: Caller): Promise<unknown> {
  const held = await found(services, sent.payment, caller);
  const { payment } = held;
  const receipt = await receiptOf(services, sent, payment.currency);
  const { by, comment } = sent;
  const added = { action: 'receipt.add' as const, said: 'received', received: [...payment.received, receipt] };
  return keptReceipts(services, held, { ...added, receipt, caller, by, comment });
}

/** Bring back the receipt the last change of the payment removed. */
async function broughtBack(
  services: Services,
  { payment: id, ...why }: z.infer<typeof RESTORE>,
  caller: Caller,
): Promise<{ readonly payment: GanttPayment }> {
  const { payment, opened } = await found(services, id, caller);
  const last = payment.log?.at(-1);
  const receipt = last?.action === 'receipt.delete' ? (last.receipt?.before ?? null) : null;
  if (receipt === null) throw new RefusedError('The last change of this payment removed no receipt');
  const back = { action: 'receipt.restore' as const, said: 'brought back the receipt of', receipt };
  const before = { payment, opened: { ...opened, seen: opened.seen - 1 } };
  return keptReceipts(services, before, { ...back, received: [...payment.received, receipt], caller, ...why });
}

/** The tools of the money received. */
export const RECEIPTS: readonly Registering[] = [
  tool({
    ...{ name: 'record_receipt', title: 'Record money received on a payment', hints: ADDS, input: RECEIPT },
    need: OF_PAYMENTS.added,
    description: 'Adds one receipt to a payment, as the receipt form does.',
    run: recorded,
  }),
  tool({
    ...{
      name: 'change_receipt',
      title: 'Change money received',
      hints: CHANGES,
      need: OF_PAYMENTS.changed,
      input: MEND,
    },
    description: 'Changes the fields named of one receipt of a payment and leaves the others as they are.',
    run: (services, { payment, receipt, by, comment, ...said }, caller) => {
      const after: Step['after'] = async (held, others, currency) => [
        ...others,
        await mended(services, held, { ...said, currency }),
      ];
      const words = { action: 'receipt.edit' as const, said: 'changed the receipt of' };
      return onReceipt(services, { payment, receipt, caller, by, comment }, { ...words, after });
    },
  }),
  tool({
    ...{
      name: 'remove_receipt',
      title: 'Remove money received',
      hints: CHANGES,
      need: OF_PAYMENTS.deleted,
      input: REMOVE,
    },
    description:
      'Removes one receipt entered by mistake. restore_receipt brings it back while nothing else of the payment changed.',
    run: (services, sent, caller) => {
      const words = { action: 'receipt.delete' as const, said: 'removed the receipt of' };
      return onReceipt(services, { ...sent, caller }, { ...words, after: (_, others) => Promise.resolve([...others]) });
    },
  }),
  tool({
    ...{ name: 'restore_receipt', title: 'Bring removed money back', hints: CHANGES, need: OF_PAYMENTS.added },
    input: RESTORE,
    description: 'Brings back the receipt the last change of the payment removed.',
    run: broughtBack,
  }),
];
