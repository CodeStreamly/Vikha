// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Rows of the database read into the domain's shapes, and the domain's values written as rows.
 *
 * @remarks
 * Every text column that holds one of a few values (an action, a source, a kind) is checked against them here, so
 * a row the migrations would not allow fails loudly instead of reaching the chart.
 */
import { decimal, moneyFromDecimal, type LogEntry, type RateSource } from '@vikha/domain';
import { sql, type Insertable, type InsertObject, type Kysely, type RawBuilder } from 'kysely';
import { z } from 'zod';
import type { StoredReceipt } from '../../domain/stored.ts';
import { minuteOf } from './connection.ts';
import type { Database, ReceiptsTable } from './schema.ts';

/** The moment in this column, as ISO 8601 in UTC; null where the column is. */
export function momentIn<T extends string | null>(column: string): RawBuilder<T> {
  return sql<T>`to_char(${sql.ref(column)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
}

/** A rate's source. */
const SOURCE = z.enum(['nbu', 'manual']);

/** A receipt row. */
interface ReceiptRow {
  readonly payment_id: string;
  readonly day: string;
  readonly amount: string;
  readonly invoice: string | null;
  readonly rate: string | null;
  readonly rate_source: string | null;
  readonly rate_asked: boolean;
}

/** A log row; `owner` is the payment's or the procurement's id. */
export interface LogRow extends EntryColumns {
  readonly owner: string;
  /** The agent that made the change for that person; null when the person did. */
  readonly agent: string | null;
  /** On a step that changed a payment's terms, those before it as JSON; null on every other. */
  readonly terms_before: unknown;
  /** On a step that deleted or changed one receipt of a payment, the receipt as it was, as JSON; null on every other. */
  readonly removed: unknown;
  /** On a step that added, restored or changed one, the receipt as it became, as JSON; null on every other. */
  readonly added: unknown;
}

/**
 * What is held under this key, which a row of the same database names.
 *
 * @throws Error when nothing is: the rows were read at two moments, and nothing may be written over them.
 */
export function heldUnder<Held>(held: ReadonlyMap<string, Held>, key: string): Held {
  const found = held.get(key);
  if (found === undefined) throw new Error(`no row is held under «${key}»`);
  return found;
}

/**
 * How many rows one statement inserts at most: PostgreSQL's protocol counts the parameters of a statement in 16 bits, so
 * it takes 65,535 of them, and no table has 65 columns.
 */
const ROWS_AT_ONCE = 1000;

/** Write the rows in their order, as many at a time as one statement takes; nothing for none. */
export async function inPortions<Row>(rows: readonly Row[], write: (some: Row[]) => Promise<unknown>): Promise<void> {
  for (let from = 0; from < rows.length; from += ROWS_AT_ONCE) await write(rows.slice(from, from + ROWS_AT_ONCE));
}

/** Put the new rows into the table in their order, as many at a time as one statement takes; nothing for none. */
export async function insertRows<Table extends keyof Database>(
  db: Kysely<Database>,
  table: Table,
  rows: readonly InsertObject<Database, Table>[],
): Promise<void> {
  await inPortions(rows, (some) => db.insertInto(table).values(some).execute());
}

/** A rate's source as kept, or none. */
export function sourceOf(text: string | null): { rateSource?: RateSource } {
  return text === null ? {} : { rateSource: SOURCE.parse(text) };
}

/** A receipt as the domain keeps it, in its payment's currency. */
export function receiptOf(row: ReceiptColumns, currency: string): StoredReceipt {
  const rate = row.rate === null ? (row.rate_asked ? { rate: null } : {}) : { rate: Number(row.rate) };
  return {
    date: row.day,
    amount: moneyFromDecimal(row.amount, currency),
    ...(row.invoice === null ? {} : { invoice: row.invoice }),
    ...rate,
    ...sourceOf(row.rate_source),
  };
}

/** A receipt's own columns: what a row holds but its payment and its place. */
type ReceiptColumns = Omit<ReceiptRow, 'payment_id'>;

/** A receipt as a row at its position, but the workspace it belongs to. */
export function receiptRow(
  paymentId: string,
  position: number,
  receipt: StoredReceipt,
): Omit<Insertable<ReceiptsTable>, 'workspace_id'> {
  return { payment_id: paymentId, position, ...receiptColumns(receipt) };
}

/** A receipt's own columns. */
export function receiptColumns(receipt: StoredReceipt): ReceiptColumns {
  return {
    day: receipt.date,
    amount: decimal(receipt.amount),
    invoice: receipt.invoice ?? null,
    rate: receipt.rate === undefined || receipt.rate === null ? null : String(receipt.rate),
    rate_source: receipt.rateSource ?? null,
    rate_asked: receipt.rate === null,
  };
}

/** A log entry as the chart reads it, its action one of these. */
export function entryOf<A extends string>(row: EntryColumns, actions: readonly [A, ...A[]]): LogEntry<A> {
  return {
    at: minuteOf(row.at),
    by: row.by_person,
    action: z.enum(actions).parse(row.action),
    summary: row.summary,
    comment: row.comment,
  };
}

/** A line of one thing's history as the chart reads it: its entry, and the agent that made the change for its person. */
export function authoredOf<A extends string>(row: AuthoredColumns, actions: readonly [A, ...A[]]): LogEntry<A> {
  const entry = entryOf(row, actions);
  return row.agent === null ? entry : { ...entry, agent: row.agent };
}

/** The lines of each history, in the order their rows came, by the id of what each is of. */
export function linesBy<R, L>(
  rows: readonly R[],
  ownerOf: (row: R) => string,
  lineOf: (row: R) => L,
): ReadonlyMap<string, L[]> {
  const owned = Map.groupBy(rows, ownerOf);
  return new Map([...owned].map(([owner, own]) => [owner, own.map(lineOf)]));
}

/** The columns every log has. */
interface EntryColumns {
  readonly at: string;
  readonly by_person: string;
  readonly action: string;
  readonly summary: string;
  readonly comment: string;
}

/** The columns of a line in the history of one thing: an entry's, and the agent that made the change; null for a person. */
type AuthoredColumns = EntryColumns & Pick<LogRow, 'agent'>;

/** A log entry's columns. */
export function entryRow<A extends string>(entry: LogEntry<A>): EntryColumns {
  return { at: entry.at, by_person: entry.by, action: entry.action, summary: entry.summary, comment: entry.comment };
}

/** The columns of a line in one thing's history. */
export function authoredRow<A extends string>(entry: LogEntry<A>): AuthoredColumns {
  return { ...entryRow(entry), agent: entry.agent ?? null };
}
