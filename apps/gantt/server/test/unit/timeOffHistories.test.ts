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
import { ConflictError } from '../../src/domain/conflict.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff, stepRow } from '../../src/infrastructure/database/timeOff.ts';
import { openDatabase } from '../servingEmpty.ts';
import { FIRST_ID, makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';

/** Dana's leave as the table of time off holds it. */
function makeTimeOffRow(): Record<string, unknown> {
  return {
    ...{ id: FIRST_ID, person: 'dev-1', first_day: '2026-12-07', last_day: '2026-12-09', hours: null },
    ...{ kind: 'leave', note: 'Trip', state: 'asked', reason: '', asked_on: '2026-12-03' },
    ...{ decided_by: null, source: null },
  };
}

/**
 * A database that keeps the workspace, whose histories were read before this row was added, and its time off after; asked
 * what differs from what is held, it names each row.
 */
function openMidway(...found: readonly Record<string, unknown>[]): Kysely<Database> {
  const answers = new WeakMap<QueryId, Record<string, unknown>[]>();
  const answering: KyselyPlugin = {
    transformQuery: ({ node, queryId }) => {
      const asked = JSON.stringify(node);
      if (asked.includes('string_agg'))
        answers.set(
          queryId,
          found.map(({ id }) => ({ id, version: 'v1' })),
        );
      else if (asked.includes('time_off_log')) answers.set(queryId, []);
      else if (asked.includes('FROM workspaces')) answers.set(queryId, [{ id: 'workspace-1' }]);
      return node;
    },
    transformResult: ({ queryId }) => Promise.resolve({ rows: answers.get(queryId) ?? [...found] }),
  };
  return openDatabase(() => undefined).withPlugin(answering);
}

test('time off added while the list is read is listed with no history yet', async () => {
  const store = new DbTimeOff(openMidway(makeTimeOffRow()), scopeFor(null));
  assert.deepEqual(await store.all(), [makeKeptTimeOff({ log: [] })]);
});

test('time off kept no more, or changed since it was opened, is not moved, and the refusal says which', async () => {
  const moving = (...found: readonly Record<string, unknown>[]): Promise<unknown> =>
    new DbTimeOff(openMidway(...found), scopeFor('workspace-1')).move({ id: FIRST_ID, seen: 1 }, () => {
      throw new Error('it is not to be moved');
    });
  await assert.rejects(moving(), new ConflictError('This time off is kept no more. Reload the page.'));
  await assert.rejects(moving(makeTimeOffRow()), /^ConflictError: This time off changed since you opened it/u);
});

test('a step that changed no terms keeps none from before it', () => {
  const step = { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' };
  assert.equal(stepRow({ time_off_id: FIRST_ID, position: 0 }, step).terms_before, null);
});
