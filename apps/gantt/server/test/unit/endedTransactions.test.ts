// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What is told when the database is lost or busy as a transaction ends, or right after it: a save already kept is
 * answered as kept, one that may have been is told as such, and what only read is told as not read, never as a save.
 */
import assert from 'node:assert/strict';
import type { CostAction, LogEntry } from '@vikha/domain';
import { sql, type Kysely, type UnknownRow } from 'kysely';
import { test } from 'vitest';
import { LostAnswerError, StoreAwayError } from '../../src/application/ports.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { authoredRow } from '../../src/infrastructure/database/rows.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTaskCopies } from '../../src/infrastructure/database/taskCopies.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeLogEntry } from '../factories.ts';
import { scriptedPool } from '../scriptedPool.ts';

/** The workspace asked about. */
const SCOPE = scopeFor('workspace-1');

/** The connection broken under the statement. */
const broken = (): Error => Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });

/** What the asking fails with. */
const failureOf = (asking: Promise<unknown>): Promise<unknown> =>
  asking.then(
    () => null,
    (error: unknown) => error,
  );

/** The log of the procurement asked about, as the database keeps it. */
const logRows = (...log: LogEntry<CostAction>[]): UnknownRow[] =>
  log.map((entry) => ({ owner: 'CO-001', ...authoredRow(entry) }));

test('a procurement deleted is answered with its whole log, however busy the database is right after it was kept', async () => {
  const [bought, gone] = [makeLogEntry<CostAction>('cost.add'), makeLogEntry<CostAction>('cost.delete')];
  const { db } = scriptedPool((text, before, values) => {
    if (before.includes('commit')) throw Object.assign(new Error('canceled'), { code: '57014' });
    if (!text.includes('FROM "cost_log"')) return [{ id: 'workspace-1' }];
    assert.deepEqual(values, ['workspace-1', ['CO-001']]);
    const isLogged = before.some((one) => one.startsWith('INSERT INTO "cost_log"'));
    return isLogged ? logRows(bought, gone) : logRows(bought);
  });
  assert.deepEqual(await new DbCosts(db, SCOPE).remove({ id: 'CO-001', seen: 1 }, gone), [bought, gone]);
});

test.each<[string, string, (costs: DbCosts) => Promise<unknown>]>([
  ['delete', '', (costs) => costs.remove({ id: 'CO-001', seen: 1 }, makeLogEntry<CostAction>('cost.delete'))],
  [
    'bring back',
    'deleted ',
    (costs) => costs.restore({ id: 'CO-001', seen: 1 }, makeLogEntry<CostAction>('cost.restore')),
  ],
])('a procurement that is not there to %s is refused by its id, and nothing is kept', async (_what, kind, mark) => {
  const { db, asked } = scriptedPool((text) => {
    if (text.includes('FROM "cost_log"')) return logRows(makeLogEntry<CostAction>('cost.add'));
    return text.startsWith('update') ? [] : [{ id: 'workspace-1' }];
  });
  await assert.rejects(mark(new DbCosts(db, SCOPE)), new RangeError(`no ${kind}procurement CO-001`));
  assert.deepEqual([asked.at(-1), asked.filter((text) => text.startsWith('INSERT'))], ['rollback', []]);
});

/** A database with no task in it whose connection breaks as the first transaction over it ends. */
function makeBreaking(): Kysely<Database> {
  const { db } = scriptedPool((text) => {
    if (text === 'commit') throw broken();
    if (text.includes('AS statuses')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    return text.includes('"tracker_pulls"') ? [{ pull: 4, as_of: '', is_part: false, state: '{}', failure: null }] : [];
  });
  return db;
}

test.each<[string, (db: Kysely<Database>) => Promise<unknown>]>([
  ['the tasks kept in Vikha', (db) => new DbTasks(db, SCOPE).all()],
  [
    'what the pulls of a tracker left',
    (db) => new DbTaskCopies(db, SCOPE).after(0, () => ({ take: () => undefined, done: () => 'taken' })),
  ],
])('%s are told as not read when the connection breaks as the reading ends, and not as a save', async (_what, read) => {
  const error = await failureOf(read(makeBreaking()));
  assert.ok(error instanceof StoreAwayError);
  assert.equal(error.message, 'The database is away: read ECONNRESET');
});

test('a save over the connection of a reading before it is told as one that may have been kept', async () => {
  const { db } = scriptedPool((text, before) => {
    if (text === 'commit' && before.includes('commit')) throw broken();
    return [];
  });
  const ask = (one: Kysely<Database>): Promise<unknown> => sql`SELECT 1`.execute(one);
  const error = await failureOf(
    db.connection().execute(async (one) => {
      await one.transaction().setAccessMode('read only').execute(ask);
      await one.transaction().execute(ask);
    }),
  );
  assert.ok(error instanceof LostAnswerError);
  assert.equal(error.message, 'The database did not say whether it kept the save: read ECONNRESET');
});
