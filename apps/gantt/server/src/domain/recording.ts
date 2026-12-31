// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording money received on a payment, and the log entry every kept change gets.
 *
 * @remarks
 * The page sends the payment with one receipt added, fixed or removed. Only `received` is taken from it; everything
 * else stays as stored. The receipts must fit the action (one more, as many, one fewer), each with a day not after
 * today, an amount above zero, and for a contract not in dollars a rate above zero with its source. One that names an
 * invoice names one of the payment's, or the one it was kept with. The author must be a person of the plan; the comment
 * is required.
 */
import { byText } from './days.ts';
import {
  TIME_OFF_ACTIONS,
  type Change,
  type GanttReceipt,
  type LogEntry,
  type ReceiptAction,
  type ReceiptChange,
} from '@vikha/domain';
import { invoicesShown, receiptKept, type StoredPayment, type StoredReceipt } from './stored.ts';

/** The reporting currency: every rate is to it. */
export const REPORTING = 'USD';

/** The longest comment a change may carry. */
const MAX_COMMENT = 2000;

/** The longest summary a change may carry. */
const MAX_SUMMARY = 500;

/** The largest amount the chart takes, exclusive. */
export const MAX_AMOUNT = 1e12;

/** The largest rate a receipt takes, exclusive. */
const MAX_RATE = 1e6;

/** How many receipts each action adds. */
const DELTA: Readonly<Record<ReceiptAction, number>> = {
  'receipt.add': 1,
  'receipt.edit': 0,
  'receipt.delete': -1,
  'receipt.restore': 1,
};

/** A change the database must not keep; the message is shown in the form. */
export class RefusedError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'RefusedError';
}

/** Why a write is refused in a copy that holds no workspace. */
export const NO_WORKSPACE = 'This copy holds no workspace yet: sign in to make one, then do this again';

/** A change refused for one field of its form, which the page marks. */
export class FieldRefusedError extends RefusedError {
  /** The field's name as the page sent it. */
  readonly field: string;

  /** The refusal of this field, with the message the form shows. */
  constructor(field: string, message: string) {
    super(message);
    this.field = field;
  }
}

/** A change refused for one field of its form, what is wrong told as a kind beside the words. */
export class FieldKindError<K extends string> extends FieldRefusedError {
  readonly kind: K;

  /** The refusal of this kind, of this field, in these words. */
  constructor(field: string, kind: K, message: string) {
    super(field, message);
    this.kind = kind;
  }
}

/** A change to a payment's receipts, who may make it, and the day it is made. */
interface Recording {
  readonly change: ReceiptChange;
  readonly people: ReadonlySet<string>;
  readonly today: string;
}

/**
 * The changes that ask no reason, since their summary says it all: the «Undo» of a delete, money not come, a check
 * switched, a problem taken back, a mark on a task, a person's card, a project made, a payment added or put back, and
 * time off, whose decline has a reason of its own.
 */
const SELF_TOLD: ReadonlySet<string> = new Set([
  ...['receipt.restore', 'cost.restore', 'project.add', 'payment.add', 'payment.back'],
  ...['payment.notCome', 'payment.unsaid'],
  ...['check.off', 'check.on', 'check.keep', 'problem.return', 'item.mark', 'person.edit'],
  ...TIME_OFF_ACTIONS,
]);

/** What is wrong with a change made by somebody the plan does not name. */
export const NOT_ON_PLAN = 'who enters it is not a person of the plan';

/** What is wrong with who makes a change or with why, unless it tells that itself; null when nothing is. */
export function reasonProblem(
  change: Omit<Change<string>, 'summary'>,
  people: ReadonlySet<string>,
  isSelfTold = SELF_TOLD.has(change.action),
): string | null {
  if (!people.has(change.by)) return NOT_ON_PLAN;
  const isReasonMissing = change.comment.trim() === '' && !isSelfTold;
  return isReasonMissing || change.comment.length > MAX_COMMENT
    ? 'a comment is required (up to 2000 characters)'
    : null;
}

/** What is wrong with the author, the comment or the summary of a change; null when nothing is. */
export function changeProblem(change: Change<string>, people: ReadonlySet<string>): string | null {
  const problem = reasonProblem(change, people);
  if (problem !== null) return problem;
  if (change.summary.trim() === '' || change.summary.length > MAX_SUMMARY) {
    return 'the change needs its summary (up to 500 characters)';
  }
  return null;
}

/** What is wrong with one receipt; null when nothing is. */
function receiptProblem(receipt: GanttReceipt, currency: string, today: string): string | null {
  if (!(receipt.amount > 0 && receipt.amount < MAX_AMOUNT)) return 'the amount must be above zero';
  if (receipt.date > today) return 'the day money came cannot be after today';
  return currency === REPORTING ? null : rateProblem(receipt, currency);
}

/** What is wrong with the rate of a receipt in another currency than the dollar; null when nothing is. */
function rateProblem(receipt: GanttReceipt, currency: string): string | null {
  const rate = receipt.rate ?? 0;
  if (!(rate > 0 && rate < MAX_RATE)) return `a rate of ${currency} to USD above zero is needed`;
  if (receipt.rateSource !== 'nbu' && receipt.rateSource !== 'manual') {
    return 'the rate needs its source (nbu or manual)';
  }
  return null;
}

/**
 * The receipts to keep for this change, checked, by day.
 *
 * @throws RefusedError with the reason the form shows.
 */
export function record(
  stored: StoredPayment,
  received: readonly GanttReceipt[],
  recording: Recording,
): StoredReceipt[] {
  const { change } = recording;
  const problem = changeProblem(change, recording.people);
  if (problem !== null) throw new RefusedError(problem);
  if (received.length - stored.received.length !== DELTA[change.action]) {
    throw new RefusedError(`${change.action} does not match the receipts sent`);
  }
  const currency = stored.amount.currency;
  for (const receipt of received) {
    const wrong = receiptProblem(receipt, currency, recording.today);
    if (wrong !== null) throw new RefusedError(`${receipt.date}: ${wrong}`);
  }
  if (change.action !== 'receipt.restore') refuseStrangeInvoice(stored, received);
  return received.map((receipt) => receiptKept(receipt, currency)).sort((a, b) => byText(a.date, b.date));
}

/**
 * Refuse a receipt that names an invoice the payment does not have; the «Undo» of a delete is not asked, since the
 * receipt it brings back must be the deleted one (`restoring.ts`).
 */
function refuseStrangeInvoice(stored: StoredPayment, received: readonly GanttReceipt[]): void {
  const own = invoicesShown(stored.invoices).map(({ id }) => id);
  const known = new Set([...own, ...stored.received.map(({ invoice }) => invoice)]);
  for (const { date, invoice } of received) {
    if (typeof invoice === 'string' && !known.has(invoice)) {
      throw new RefusedError(`${date}: the payment has no invoice ${invoice}`);
    }
  }
}

/** The log entry of a kept change, at `2026-12-03T14:05` in the team's time zone. */
export function logged<A extends string>(change: Change<A>, at: string): LogEntry<A> {
  const { by, agent, action, summary, comment } = change;
  const entry = { at, by, action, summary: summary.trim(), comment: comment.trim() };
  return agent === undefined ? entry : { ...entry, agent };
}

/** What a kept thing says, without these of its fields: which one it is, and its history. */
export function without<Kept extends object, Left extends keyof Kept>(
  kept: Kept,
  left: readonly Left[],
): Omit<Kept, Left> {
  const said = { ...kept };
  for (const name of left) Reflect.deleteProperty(said, name);
  return said;
}
