// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A database that answers from a script, for what a store asks it, in which order, and what it makes of the answers.
 *
 * @remarks
 * What PostgreSQL makes of the statements is for the integration tests, but for one thing: a statement that names more
 * values than it takes is refused here too, so whatever writes many rows is held to it by any test that gives it them.
 */
import type { Kysely, KyselyPlugin, UnknownRow } from 'kysely';
import type { Database } from '../src/infrastructure/database/schema.ts';
import { openDatabase } from './servingEmpty.ts';

/** A statement as the database is given it: its text on one line, and its values. */
interface Asked {
  readonly text: string;
  readonly values: readonly unknown[];
}

/** Each of these statements up to its conditions, with its values. */
export const upToWhere = (asked: readonly Asked[]): unknown[] =>
  asked.map(({ text, values }) => [text.split(/ where /iu)[0], values]);

/** The most values one statement can name (PostgreSQL 17, appendix K, Limits: query parameters). */
const MOST_VALUES = 65_535;

/** The rows a statement is answered with, by its text and its values. */
type Script = (text: string, values: readonly unknown[]) => UnknownRow[];

/** A database answering by this script, and each statement it was asked, in order. */
export function scriptedDatabase(script: Script): { readonly db: Kysely<Database>; readonly asked: Asked[] } {
  const asked: Asked[] = [];
  const db = openDatabase(({ query: { sql: text, parameters } }) => {
    asked.push({ text: text.replaceAll(/\s+/gu, ' '), values: parameters });
  });
  const answering: KyselyPlugin = {
    transformQuery: ({ node }) => node,
    transformResult: () => {
      const { text = '', values = [] } = asked.at(-1) ?? {};
      if (values.length > MOST_VALUES) throw new RangeError(`${String(values.length)} values: ${text.slice(0, 40)}`);
      return Promise.resolve({ rows: script(text, values) });
    },
  };
  return { db: db.withPlugin(answering), asked };
}
