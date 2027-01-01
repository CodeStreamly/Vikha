// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A record read while a colleague saves it: its history is read to the end before anything else of it, so what is shown
 * is never older than the history it comes with, and a save on it is refused rather than kept over the colleague's.
 *
 * @remarks
 * The database is a stand-in that holds nothing and tells of each reading; two saves at once on the real one are in
 * `test/integration/conflicts.test.ts`.
 */
import assert from 'node:assert/strict';
import type { Kysely, KyselyPlugin, QueryId, UnknownRow } from 'kysely';
import { test } from 'vitest';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { openDatabase } from '../servingEmpty.ts';
import { FIRST_ID } from '../timeOff.ts';

/** The row that says a record differs from what the server holds of it. */
const OTHER = { id: FIRST_ID, version: 'v1' };

/** Which part of a record a statement reads; null for the one that asks what differs from what is held. */
type Part = 'history' | 'words' | null;

/** The part this statement reads. */
function partOf(statement: string): Part {
  if (statement.includes('string_agg')) return null;
  return /"name":"\w+_log"/u.test(statement) ? 'history' : 'words';
}

/** A database that names one record as other than held and finds no rows, and what was asked and answered, in order. */
function openTelling(): { readonly db: Kysely<Database>; readonly told: string[] } {
  const told: string[] = [];
  const parts = new WeakMap<QueryId, Part>();
  const answered = (part: Part): UnknownRow[] => {
    if (part === null) return [OTHER];
    told.push(`${part} answered`);
    return [];
  };
  const telling: KyselyPlugin = {
    transformQuery: ({ node, queryId }) => {
      const part = partOf(JSON.stringify(node));
      parts.set(queryId, part);
      if (part !== null) told.push(`${part} asked`);
      return node;
    },
    transformResult: ({ queryId }) => Promise.resolve({ rows: answered(parts.get(queryId) ?? null) }),
  };
  return { db: openDatabase(() => undefined).withPlugin(telling), told };
}

/** The workspace read. */
const SCOPE = scopeFor('workspace-1');

test.each<[string, (db: Kysely<Database>) => Promise<unknown>]>([
  ['a payment', (db) => new DbPayments(db, SCOPE).get('PL-1')],
  ['a procurement', (db) => new DbCosts(db, SCOPE).get('CO-1')],
  ['a procurement deleted', (db) => new DbCosts(db, SCOPE).deleted('CO-1')],
  ['the time off', (db) => new DbTimeOff(db, SCOPE).all()],
  ['the cards of the people', (db) => new DbCards(db, SCOPE).all()],
  ['the projects', (db) => new DbProjects(db, SCOPE).all()],
])('the history of %s is read to its end before the rest of it', async (_what, read) => {
  const { db, told } = openTelling();
  await read(db);
  assert.deepEqual(told.slice(0, 3), ['history asked', 'history answered', 'words asked']);
});
