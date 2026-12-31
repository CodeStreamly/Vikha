// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The log of a payment in the database: its lines, the receipt a step changed and what it changed of the payment.
 *
 * @remarks
 * What a line keeps beside its words is JSON under the names of the columns it was in; an amount is a decimal string.
 */
import { z } from 'zod';
import type { StoredBefore, StoredReceipt, StoredStep } from '../../domain/stored.ts';
import { OUT_KIND, termsColumns, termsIn, WHY } from './paymentColumns.ts';
import type { In } from './queries.ts';
import { authoredOf, authoredRow, receiptColumns, receiptOf, type LogRow } from './rows.ts';

/** The actions of a payment's log. */
export const ACTIONS = [
  'receipt.add',
  'receipt.edit',
  'receipt.delete',
  'receipt.restore',
  'payment.edit',
  'payment.assign',
  'payment.restore',
  'payment.notCome',
  'payment.unsaid',
  'payment.add',
  'payment.out',
  'payment.back',
] as const;

/** A receipt as a log step keeps it: the receipts row's columns but the payment and the place, and its currency. */
const RECEIPT = z.object({
  day: z.string(),
  amount: z.string(),
  currency: z.string(),
  invoice: z.string().nullable(),
  rate: z.string().nullable(),
  rate_source: z.string().nullable(),
  rate_asked: z.boolean(),
});

/** A question as a log step keeps it. */
const QUESTION = z.object({ on: z.string(), by: z.string(), at: z.string() });

/** The terms before a change, as its log step keeps them: the payments row's own columns, the question whole. */
const TERMS = z.object({
  project: z.string().nullable(),
  title: z.string(),
  amount: z.string().nullable(),
  currency: z.string(),
  amount_why: WHY.nullable().default(null),
  awaited_since: z.string().nullable().default(null),
  due_by_contract: z.string().nullable(),
  terms_days: z.number(),
  question: QUESTION.exactOptional(),
});

/** What a log step keeps of the payment before it: its terms, the question the step ended, or the taking out it undid. */
const BEFORE = z.union([
  TERMS,
  z.object({ question: QUESTION }),
  z.object({ out: z.object({ kind: OUT_KIND, comment: z.string(), by: z.string(), at: z.string() }) }),
]);

/** What a log step keeps of the payment before it, as JSON; null for none. */
function beforeKept(before: StoredBefore | undefined): string | null {
  if (before === undefined) return null;
  if (!('title' in before)) return JSON.stringify(before);
  return JSON.stringify({ ...termsColumns(before), question: before.question });
}

/** What a log step kept of the payment before it. */
function beforeIn(kept: unknown): StoredBefore {
  const before = BEFORE.parse(kept);
  if (!('title' in before)) return before;
  const { question } = before;
  return { ...termsIn(before), ...(question === undefined ? {} : { question }) };
}

/** A receipt as a log step keeps it; null for none. */
function receiptKept(receipt: StoredReceipt | null | undefined): string | null {
  if (receipt === null || receipt === undefined) return null;
  return JSON.stringify({ ...receiptColumns(receipt), currency: receipt.amount.currency });
}

/** The receipt a log step kept, in the currency it was in; null for none. */
function receiptIn(kept: unknown): StoredReceipt | null {
  if (kept === null) return null;
  const { currency, ...columns } = RECEIPT.parse(kept);
  return receiptOf(columns, currency);
}

/** A line of a payment's log, with the receipt it changed and what it changed of the payment as it was before. */
export function stepOf(row: LogRow): StoredStep {
  const receipt = { before: receiptIn(row.removed), after: receiptIn(row.added) };
  const isOfReceipt = receipt.before !== null || receipt.after !== null;
  const entry = { ...authoredOf(row, ACTIONS), ...(isOfReceipt ? { receipt } : {}) };
  return row.terms_before === null ? entry : { ...entry, before: beforeIn(row.terms_before) };
}

/** Write a line of the payment's log, with the receipt it changed and what it changed of the payment as it was before. */
export async function writeStep(
  { db, scope }: In,
  id: string,
  { before, receipt, ...entry }: StoredStep,
): Promise<void> {
  await db
    .insertInto('payment_log')
    .values({
      ...authoredRow(entry),
      payment_id: id,
      terms_before: beforeKept(before),
      removed: receiptKept(receipt?.before),
      added: receiptKept(receipt?.after),
      workspace_id: scope,
    })
    .execute();
}
