// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the PM's payments file holds, as far as the chart reads it.
 *
 * @remarks
 * Infrastructure validates the file against these shapes (zod, `infrastructure/parse.ts`) before the domain sees it;
 * keys the chart does not read are dropped there. An optional key may also arrive as `undefined`, as a validator
 * writes it.
 */

/** Every key of a row of the payments file optional, and null or missing alike. */
type Loose<Row> = { [K in keyof Row]?: Row[K] | null | undefined };

/** An invoice row of the payments file. */
export type RawInvoice = Loose<{
  no: string;
  date: string;
  period: string;
  amount: number;
  currency: string;
  amount_usd: number;
  status: string;
  received_usd: number;
  paid_on: string;
}>;

/** A payment row of the payments file: who and what it is for, and its terms. */
export type RawPayment = { id: string; invoices?: RawInvoice[] | undefined } & Loose<{
  client: string;
  project: string;
  what: string;
  milestone_epic: string;
  invoice_task: string;
  plan_status: string;
}> &
  Loose<{ trigger: string; terms_days: number; amount: number; currency: string; due_by_contract: string }>;

/** The PM's payments file. */
export interface RawPaymentsDoc {
  settings?:
    { rates_to_usd?: Record<string, number> | undefined; paid_when_received_share?: number | undefined } | undefined;
  payments?: RawPayment[] | undefined;
}
