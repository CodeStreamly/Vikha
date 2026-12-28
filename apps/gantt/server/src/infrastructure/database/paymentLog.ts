// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The log of a payment in the database: its lines, the receipt a step changed and the terms before a change.
 *
 * @remarks
 * What a line keeps beside its words is JSON under the names of the columns it was in; an amount is a decimal string.
 */
import { moneyFromDecimal } from '@vikha/domain';
import { z } from 'zod';
import type { StoredReceipt, StoredStep, StoredTerms } from '../../domain/stored.ts';
import { moneyColumns, type In } from './queries.ts';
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

/** The terms before a change, as its log step keeps them: the payments row's own columns. */
const BEFORE = z.object({
  project: z.string().nullable(),
  title: z.string(),
  amount: z.string(),
  currency: z.string(),
  due_by_contract: z.string().nullable(),
  terms_days: z.number(),
});

/** The columns a payment's terms are kept in. */
export function termsColumns(terms: StoredTerms): z.infer<typeof BEFORE> {
  return {
    project: terms.project,
    title: terms.title,
    ...moneyColumns(terms.amount),
    due_by_contract: terms.dueByContract,
    terms_days: terms.termsDays,
  };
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

/** A line of a payment's log, with the receipt it changed and the terms before it when it changed them. */
export function stepOf(row: LogRow): StoredStep {
  const receipt = { before: receiptIn(row.removed), after: receiptIn(row.added) };
  const isOfReceipt = receipt.before !== null || receipt.after !== null;
  const entry = { ...authoredOf(row, ACTIONS), ...(isOfReceipt ? { receipt } : {}) };
  if (row.terms_before === null) return entry;
  const { amount, currency, due_by_contract, terms_days, ...named } = BEFORE.parse(row.terms_before);
  const before = { ...named, dueByContract: due_by_contract, termsDays: terms_days };
  return { ...entry, before: { ...before, amount: moneyFromDecimal(amount, currency) } };
}

/** Write a line of the payment's log, with the receipt it changed and the terms before it when it changed them. */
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
      terms_before: before === undefined ? null : JSON.stringify(termsColumns(before)),
      removed: receiptKept(receipt?.before),
      added: receiptKept(receipt?.after),
      workspace_id: scope,
    })
    .execute();
}
