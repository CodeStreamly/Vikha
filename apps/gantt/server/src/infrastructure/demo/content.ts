// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace's invented studio beyond its tasks: the team, the clients' payments, the procurements and who
 * sees what, dated from the day the demo was made.
 *
 * @remarks
 * The studio is `studio.json` beside it, every name invented (`product.md`), its days counted from the day the demo
 * was made; the PM's seat is the newcomer's. The use case puts each part in through the same use cases the page and
 * an agent call (`application/demo.ts`).
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { DemoContent, DemoCost, DemoMember, DemoReceipt } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import type { RawInvoice, RawPayment, RawPaymentsDoc } from '../../domain/raw.ts';
import type { TeamToml } from '../../domain/team.ts';

/** A day, counted from the day the demo was made. */
const DAY = z.number().int();

/** A person: id, name, email, weekly hours (none for the PM's seat) and time off as first and last days. */
const PERSON = z.tuple([z.string(), z.string(), z.string(), z.number().nullable(), z.array(z.tuple([DAY, DAY]))]);

/** A payment: id, client, project, what, amount, currency, due, its milestone and its invoice. */
const PAYMENT = z.tuple([
  z.string(),
  z.string(),
  z.string(),
  z.string(),
  z.number(),
  z.string(),
  DAY,
  /** Due after a milestone: its epic, the days of terms, and the task that sends the invoice. */
  z.tuple([z.string(), z.number(), z.string().nullable()]).nullable(),
  /** Its invoice: number, the day sent, and, once paid, the USD received and the day. */
  z.tuple([z.string(), DAY, z.tuple([z.number(), DAY]).nullable()]).nullable(),
]);

/** Money received: the payment, the day, the amount in its currency and the rate to USD. */
const RECEIPT = z.tuple([z.string(), DAY, z.number(), z.number()]);

/** A procurement in USD: kind, title, vendor, project, amount, billing, first and last day, seats, owner, note, payments. */
const COST = z.tuple([
  z.enum(['tool', 'contractor', 'other', 'fee']),
  z.string(),
  z.string(),
  z.string().nullable(),
  z.number(),
  z.enum(['month', 'year', 'once']),
  DAY,
  DAY.nullable(),
  z.number().nullable(),
  z.string(),
  z.string(),
  z.array(z.string()),
]);

/** A member besides the owner: email, their id on the team, role, and the projects they see (null: every one). */
const MEMBER = z.tuple([
  z.string(),
  z.string(),
  z.enum(['manager', 'member', 'finance', 'client']),
  z.array(z.string()).nullable(),
]);

/** The studio as `studio.json` holds it. */
const STUDIO_FILE = z.strictObject({
  timezone: z.string(),
  seat: z.string(),
  columns: z.record(z.string(), z.string()),
  people: z.array(PERSON),
  rates: z.record(z.string(), z.number()),
  paidShare: z.number(),
  payments: z.array(PAYMENT),
  receipts: z.array(RECEIPT),
  costs: z.array(COST),
  members: z.array(MEMBER),
});

/** A client's payment as the file holds it. */
type PaymentRow = z.infer<typeof PAYMENT>;

/** The studio's file, read and checked once, on first use. */
let studio: z.infer<typeof STUDIO_FILE> | undefined;

/** The studio's file, checked. */
function studioFile(): z.infer<typeof STUDIO_FILE> {
  studio ??= STUDIO_FILE.parse(JSON.parse(readFileSync(new URL('studio.json', import.meta.url), 'utf8')));
  return studio;
}

/** The studio's team, its time off dated from the day the demo was made. */
function team(made: string): TeamToml {
  const { timezone, people } = studioFile();
  const person = people.map(([account, name, email, hours, away]) => ({
    name,
    account,
    email,
    ...(hours === null ? {} : { week_hours: hours }),
    ...(away.length === 0 ? {} : { away: away.map(([from, to]) => `${addDays(made, from)}..${addDays(made, to)}`) }),
  }));
  return { timezone, person };
}

/** A payment's invoice, dated: sent, and paid when it was. */
function invoiceOf(row: PaymentRow, [no, sent, paid]: NonNullable<PaymentRow[8]>, made: string): RawInvoice {
  const date = addDays(made, sent);
  const base = { no, date, period: date.slice(0, 7) };
  if (paid === null) return { ...base, amount: row[4], currency: row[5], status: 'sent' };
  const [usd, on] = paid;
  return { ...base, amount_usd: usd, status: 'paid', received_usd: usd, paid_on: addDays(made, on) };
}

/** How a payment falls due: at the start, or some days after a milestone. */
function termsOf(milestone: PaymentRow[7]): Pick<RawPayment, 'trigger' | 'terms_days'> & Partial<RawPayment> {
  if (milestone === null) return { trigger: 'start', terms_days: 0 };
  const [epic, days, task] = milestone;
  return {
    trigger: 'milestone',
    milestone_epic: epic,
    terms_days: days,
    ...(task === null ? {} : { invoice_task: task }),
  };
}

/** A payment as the PM's payments file holds it. */
function paymentOf(row: PaymentRow, made: string): RawPayment {
  const [id, client, project, what, amount, currency, due, milestone, invoice] = row;
  const invoices = invoice === null ? {} : { invoices: [invoiceOf(row, invoice, made)] };
  const terms = termsOf(milestone);
  return { id, client, project, what, ...terms, amount, currency, due_by_contract: addDays(made, due), ...invoices };
}

/** The clients' payments, with the planning rates. */
function payments(made: string): RawPaymentsDoc {
  const { rates, paidShare } = studioFile();
  return {
    settings: { rates_to_usd: { ...rates }, paid_when_received_share: paidShare },
    payments: studioFile().payments.map((row) => paymentOf(row, made)),
  };
}

/** Money received besides what the invoices say was paid. */
function receipts(made: string): DemoReceipt[] {
  return studioFile().receipts.map(([payment, day, amount, rate]) => ({
    payment,
    date: addDays(made, day),
    amount,
    rate,
    rateSource: 'manual',
  }));
}

/** What the studio pays for, from its first day. */
function costs(made: string): DemoCost[] {
  return studioFile().costs.map(
    ([kind, title, vendor, project, amount, billing, from, to, seats, owner, note, paid]) => ({
      kind,
      title,
      vendor,
      project,
      amount,
      currency: 'USD',
      billing,
      seats,
      owner,
      note,
      from: addDays(made, from),
      to: to === null ? null : addDays(made, to),
      ...(paid.length === 0 ? {} : { payments: paid }),
    }),
  );
}

/** Who sees what besides the owner. */
function members(): readonly DemoMember[] {
  return studioFile().members.map(([email, person, role, projects]) => ({ email, person, role, projects }));
}

/** The invented studio. */
export const STUDIO: DemoContent = {
  get seat(): string {
    return studioFile().seat;
  },
  team,
  payments,
  receipts,
  costs,
  members,
};
