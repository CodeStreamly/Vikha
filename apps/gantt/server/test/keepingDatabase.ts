// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A database that keeps each row written into it and answers a reading of a table with all it has there, for a record
 * that is to be read back as it was written.
 *
 * @remarks
 * It narrows, orders and changes nothing: what PostgreSQL makes of the statements is for the integration tests. It holds
 * one workspace, so a save in it goes through, and refuses an insert with no row as PostgreSQL does.
 */
import { sql, type Kysely, type UnknownRow } from 'kysely';
import type { Scope } from '../src/infrastructure/database/queries.ts';
import type { Database } from '../src/infrastructure/database/schema.ts';
import { scriptedDatabase } from './scriptedDatabase.ts';

/** The workspace it holds. */
export const ACME: Scope = sql<string>`${'acme'}`;

/** A value as it is read back: what was written as JSON is no text any more. */
const readBack = (value: unknown): unknown =>
  typeof value === 'string' && value.startsWith('{') ? JSON.parse(value) : value;

/**
 * The rows a statement writes: its table, and each row by the names of its columns, a line of a history saying also
 * whose it is, as the stores ask for it; null for a statement that writes none.
 */
function rowsWritten(text: string, values: readonly unknown[]): { readonly table: string; rows: UnknownRow[] } | null {
  const [, table, named, given] =
    /^insert into "(\w+)" \(([^)]+)\) values (.+?)(?: on conflict .*)?$/iu.exec(text) ?? [];
  if (table === undefined || named === undefined || given === undefined) {
    if (text.startsWith('insert')) throw new SyntaxError(`an insert with no row: ${text}`);
    return null;
  }
  const columns = named.replaceAll('"', '').split(', ');
  const rows = given.split('), (').map((_row, at) => {
    const own = values.slice(at * columns.length, (at + 1) * columns.length);
    const row = Object.fromEntries(columns.map((column, place) => [column, readBack(own[place])]));
    return table.endsWith('_log') ? { ...row, owner: row['payment_id'] ?? row['cost_id'] } : row;
  });
  return { table, rows };
}

/** A database that keeps what is written, and every statement it was asked. */
export function keepingDatabase(): { readonly db: Kysely<Database>; readonly asked: readonly { text: string }[] } {
  const kept = new Map<string, UnknownRow[]>([['workspaces', [{ id: 'acme' }]]]);
  return scriptedDatabase((text, values) => {
    const written = rowsWritten(text, values);
    if (written === null) return kept.get(/ from "?(\w+)/iu.exec(text)?.[1] ?? '') ?? [];
    kept.set(written.table, [...(kept.get(written.table) ?? []), ...written.rows]);
    return [];
  });
}
