// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The one-time import of the PM's payments file into our database: the file reshaped, nothing corrected.
 *
 * @remarks
 * `id`, `what` become `id`, `title`; `milestone_epic`, `invoice_task` become `epic`, `task` (a monthly fee gets no
 * epic: it is due by its contract date, not a milestone's); `invoices[]` become invoices, and those with
 * `received_usd` become money received with that day's rate. `trigger` «start» is a prepayment (`before`). A
 * cancelled row is skipped; a row filed under «Referrals» is money we pay, not a receivable, so it is not imported.
 * A receipt's rate is known only when the invoice is in the contract currency with both its amount and the dollars
 * received written: a paid invoice came in full, else the part the dollars cover at the invoice's own rate. Money
 * received in another currency than the contract's is counted at the planning rate and its `rate` is null, so the
 * chart asks for it. A rate from the file is `manual`: the bank's, not the official one. A row under an id Vikha gives
 * to a payment added in it is not imported: that payment is kept as a person wrote it.
 */
import { moneyOf, roundHalfEven, type GanttItem, type GanttPlan, type GanttProject } from '@vikha/domain';
import { isAddedHere } from './addingPayment.ts';
import { byText } from './days.ts';
import { projectNamed } from './projects.ts';
import type { RawInvoice, RawPayment, RawPaymentsDoc } from './raw.ts';
import { REPORTING } from './recording.ts';
import { filled, nonZero } from './values.ts';
import type { StoredFinance, StoredInvoice, StoredPayment, StoredReceipt } from './stored.ts';

/** The share received that counts as paid, when no file says. */
const PAID_SHARE = 0.95;

/** The payments the file holds, the planning rates, the paid share, and what could not be read exactly. */
export interface Imported {
  readonly payments: StoredPayment[];
  readonly rates: Readonly<Record<string, number>>;
  readonly paidShare: number;
  readonly gaps: string[];
}

/** The project of the task a payment hangs on (its invoice task, else its milestone); null when none. */
function projectByKey(p: RawPayment, byKey: ReadonlyMap<string, GanttItem>): string | null {
  const keys = [filled(p.invoice_task), filled(p.milestone_epic)];
  const projects = keys.map((key) => (key === null ? null : filled(byKey.get(key)?.project)));
  return projects.find((project) => project !== null) ?? null;
}

/** The project whose name starts the client's name, or that the client's name starts; null when none. */
function projectByClient(client: string | null, projects: readonly GanttProject[]): string | null {
  if (client === null) return null;
  const found = projects.find(
    ({ name }) => name.toLowerCase().startsWith(client) || client.startsWith(name.toLowerCase()),
  );
  return found?.id ?? null;
}

/**
 * The chart's project of a payment: from the task it hangs on, else by its name, its code or a former name; by the
 * client's name only for a row that names no project, so a name nobody has waits for a person to assign it.
 */
function projectId(
  p: RawPayment,
  byKey: ReadonlyMap<string, GanttItem>,
  projects: readonly GanttProject[],
): string | null {
  const said = (p.project ?? '').trim();
  const named = projectByKey(p, byKey) ?? projectNamed(projects, said);
  if (named !== null || said !== '') return named;
  return projectByClient(filled(p.client?.trim().toLowerCase()), projects);
}

/** The first day of an invoice's period, or null without one. */
function periodStart(invoice: RawInvoice): string | null {
  const period = filled(invoice.period);
  return period === null ? null : `${period.slice(0, 7)}-01`;
}

/** The day money came: paid on, else the invoice's day, else the first of its period (a gap). */
function receiptDay(id: string, invoice: RawInvoice, gaps: string[]): string | null {
  const known = filled(invoice.paid_on) ?? filled(invoice.date);
  if (known !== null) return known;
  const start = periodStart(invoice);
  gaps.push(
    start === null
      ? `${id}: money received with no day and no period; not shown`
      : `${id}: money received in ${start.slice(0, 7)} has no day; shown on the 1st`,
  );
  return start;
}

/** The amount in the contract currency, that day's rate, and whether a rate applies at all. */
function received(
  currency: string,
  invoice: RawInvoice & { readonly received_usd: number },
  planning: number,
): readonly [number, number | null, boolean] {
  const usd = invoice.received_usd;
  const amount = nonZero(invoice.amount);
  const amountUsd = nonZero(invoice.amount_usd);
  if (invoice.currency === currency && amount !== null && amountUsd !== null) {
    const full = invoice.status === 'paid' ? amount : (amount * usd) / amountUsd;
    return [full, usd / full, currency !== REPORTING];
  }
  if (currency === REPORTING) return [usd, null, false];
  return [usd / planning, null, true];
}

/**
 * The money received on a payment, by day.
 *
 * @knownIssue defect - a currency the file gives no planning rate for is counted one to one with the dollar, and no gap
 * says so (#791)
 */
function receipts(p: RawPayment, currency: string, book: Imported): StoredReceipt[] {
  const out = (p.invoices ?? []).flatMap((invoice): StoredReceipt[] => {
    const usd = nonZero(invoice.received_usd);
    if (usd === null) return [];
    const date = receiptDay(p.id, invoice, book.gaps);
    if (date === null) return [];
    const [amount, rate, hasRate] = received(currency, { ...invoice, received_usd: usd }, book.rates[currency] ?? 1);
    const base = { date, amount: moneyOf(amount, currency) };
    if (!hasRate) return [base];
    return [rate === null ? { ...base, rate: null } : { ...base, rate: roundHalfEven(rate, 6), rateSource: 'manual' }];
  });
  return out.sort((a, b) => byText(a.date, b.date));
}

/** The invoices of a payment, each with a day (the first of its period when it has no date). */
function invoices(p: RawPayment, currency: string): StoredInvoice[] {
  return (p.invoices ?? []).flatMap((invoice): StoredInvoice[] => {
    const date = filled(invoice.date) ?? periodStart(invoice);
    const amount = moneyOf(nonZero(invoice.amount) ?? 0, currency);
    return date === null ? [] : [{ number: filled(invoice.no) ?? '', date, amount }];
  });
}

/** The day by contract, else the first invoice's (a gap), else none (a gap). */
function due(p: RawPayment, held: readonly StoredInvoice[], gaps: string[]): string | null {
  const contract = filled(p.due_by_contract);
  if (contract !== null) return contract;
  const first = held.map((invoice) => invoice.date).sort(byText)[0];
  const what = first === undefined ? 'no invoice date either; kept without a date' : "the first invoice's date is used";
  gaps.push(`${p.id}: no date by contract; ${what}`);
  return first ?? null;
}

/** What a row says of its milestone, its invoice task and how it falls due. */
function terms(p: RawPayment): Pick<StoredPayment, 'epic' | 'task' | 'termsDays' | 'trigger'> {
  return {
    epic: p.trigger === 'monthly' ? null : (p.milestone_epic ?? null),
    task: p.invoice_task ?? null,
    termsDays: nonZero(p.terms_days) ?? 0,
    trigger: p.trigger === 'start' ? 'before' : 'after',
  };
}

/** A row of the file as our database keeps it. */
function stored(p: RawPayment, project: string | null, book: Imported): StoredPayment {
  const currency = filled(p.currency) ?? REPORTING;
  const held = invoices(p, currency);
  return {
    id: p.id,
    project,
    label: (filled(p.project) ?? filled(p.client) ?? '').trim(),
    title: filled(p.what) ?? p.id,
    ...terms(p),
    amount: moneyOf(nonZero(p.amount) ?? 0, currency),
    dueByContract: due(p, held, book.gaps),
    invoices: held,
    received: receipts(p, currency, book),
    log: [],
  };
}

/** Whether a row is a referral fee we pay, filed under «Referrals». */
function isReferral(p: RawPayment): boolean {
  return [p.client ?? '', p.project ?? ''].some((name) => name.trim().toLowerCase().startsWith('referral'));
}

/** The money settings a workspace starts with, dollars alone; `since`: when its first payment is added, null for none. */
export function startingFinance(since: string | null): StoredFinance {
  return { reporting: REPORTING, rates: { [REPORTING]: 1 }, rateSources: {}, paidShare: PAID_SHARE, since };
}

/** Why a row of the file is not imported, in words; null when it is. */
function whyLeftOut(p: RawPayment): string | null {
  if (isReferral(p)) return 'a referral fee we pay, not a receivable';
  return isAddedHere(p.id) ? 'an id Vikha gives only to a payment added in it' : null;
}

/** The book an import fills: the planning rates and the paid share of the file, or their defaults. */
function emptyBook(doc: RawPaymentsDoc): Imported {
  const settings = doc.settings ?? {};
  const given = settings.rates_to_usd ?? {};
  const rates = Object.keys(given).length > 0 ? given : { [REPORTING]: 1 };
  return { payments: [], rates, paidShare: settings.paid_when_received_share ?? PAID_SHARE, gaps: [] };
}

/** The payments file as the database's payments, each placed in a project where one matches. */
export function imported(doc: RawPaymentsDoc, { items, projects }: Pick<GanttPlan, 'items' | 'projects'>): Imported {
  const former = items.flatMap((item) => (item.formerKeys ?? []).map((key) => [key, item] as const));
  const byKey = new Map([...former, ...items.map((item) => [item.key, item] as const)]);
  const book = emptyBook(doc);
  for (const p of doc.payments ?? []) {
    if ((p.plan_status ?? '').toLowerCase() === 'cancelled') continue;
    const why = whyLeftOut(p);
    if (why !== null) {
      book.gaps.push(`${p.id}: ${why}; not imported`);
      continue;
    }
    const project = projectId(p, byKey, projects);
    if (project === null) {
      book.gaps.push(`${p.id}: no project of the plan matches «${p.project ?? 'None'}»; kept without a project`);
    }
    book.payments.push(stored(p, project, book));
  }
  return book;
}
