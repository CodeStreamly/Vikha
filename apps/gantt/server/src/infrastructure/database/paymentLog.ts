// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The log of a payment in the database: its lines, the receipt a delete removed and the terms before a change.
 *
 * @remarks
 * What a line keeps beside its words is JSON under the names of the columns it was in; an amount is a decimal string.
 */
import { moneyFromDecimal } from '@vikha/domain';
import { sql } from 'kysely';
import { z } from 'zod';
import type { TermsStep } from '../../application/ports.ts';
import type { StoredReceipt, StoredStep, StoredTerms } from '../../domain/stored.ts';
import { moneyColumns, type In } from './queries.ts';
import { entryOf, entryRow, receiptColumns, receiptOf, type LogRow } from './rows.ts';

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

/** A receipt a delete removed, as its log step keeps it: the receipts row's columns but the payment and the place. */
const REMOVED = z.object({
  day: z.string(),
  amount: z.string(),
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

/** A line of a payment's log, with the terms before it when it changed them. */
export function stepOf(row: LogRow): StoredStep {
  const entry = entryOf(row, ACTIONS);
  if (row.terms_before === null) return entry;
  const { amount, currency, due_by_contract, terms_days, ...named } = BEFORE.parse(row.terms_before);
  const before = { ...named, dueByContract: due_by_contract, termsDays: terms_days };
  return { ...entry, before: { ...before, amount: moneyFromDecimal(amount, currency) } };
}

/** Write a line that changed the payment's terms, with those before it. */
export async function writeTermsStep({ db, scope }: In, id: string, { before, ...entry }: TermsStep): Promise<void> {
  await db
    .insertInto('payment_log')
    .values({
      ...entryRow(entry),
      payment_id: id,
      terms_before: JSON.stringify(termsColumns(before)),
      workspace_id: scope,
    })
    .execute();
}

/** Keep on the payment's last log step, just written under its lock, the receipt that step removed. */
export async function keepRemoved({ db, scope }: In, id: string, removed: StoredReceipt): Promise<void> {
  await sql`UPDATE payment_log SET removed = ${JSON.stringify(receiptColumns(removed))}::jsonb
    WHERE id = (SELECT max(id) FROM payment_log WHERE payment_id = ${id} AND workspace_id = ${scope})`.execute(db);
}

/** The receipt each step of the payment's log removed, in the log's order; null on a step that removed none. */
export async function removedOn({ db, scope }: In, id: string): Promise<(StoredReceipt | null)[]> {
  const rows = await sql<{ removed: unknown; currency: string }>`SELECT l.removed, p.currency
    FROM payment_log l JOIN payments p ON p.id = l.payment_id AND p.workspace_id = l.workspace_id
    WHERE l.payment_id = ${id} AND l.workspace_id = ${scope} ORDER BY l.at, l.id`.execute(db);
  return rows.rows.map((r) => {
    if (r.removed === null) return null;
    return receiptOf({ ...REMOVED.parse(r.removed), payment_id: id }, r.currency);
  });
}
