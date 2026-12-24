// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's time off read while a colleague adds some: the rows and their histories are two readings, so one may
 * come without the other.
 *
 * @remarks
 * The database is a stand-in that answers with one row and no history; the real one is in
 * `test/integration/timeOff.test.ts`.
 */
import assert from 'node:assert/strict';
import type { Kysely, KyselyPlugin, QueryId } from 'kysely';
import { test } from 'vitest';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { openDatabase } from '../servingEmpty.ts';
import { FIRST_ID, makeKeptTimeOff } from '../timeOff.ts';

/** Dana's leave as the table of time off holds it. */
function makeTimeOffRow(): Record<string, unknown> {
  return {
    ...{ id: FIRST_ID, person: 'dev-1', first_day: '2026-12-07', last_day: '2026-12-09', hours: null },
    ...{ kind: 'leave', note: 'Trip', state: 'asked', reason: '', asked_on: '2026-12-03' },
    ...{ decided_by: null, source: null },
  };
}

/** A database whose histories were read before this row was added, and its time off after. */
function openMidway(row: Record<string, unknown>): Kysely<Database> {
  const histories = new WeakSet<QueryId>();
  const answering: KyselyPlugin = {
    transformQuery: ({ node, queryId }) => {
      if (JSON.stringify(node).includes('time_off_log')) histories.add(queryId);
      return node;
    },
    transformResult: ({ queryId }) => Promise.resolve({ rows: histories.has(queryId) ? [] : [row] }),
  };
  return openDatabase(() => undefined).withPlugin(answering);
}

test('time off added while the list is read is listed with no history yet', async () => {
  const store = new DbTimeOff(openMidway(makeTimeOffRow()), scopeFor(null));
  assert.deepEqual(await store.all(), [makeKeptTimeOff({ log: [] })]);
});
