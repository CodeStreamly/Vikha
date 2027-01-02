// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A database that lets a connection in and then says nothing: whoever asked is told in time, the connection is closed,
 * and the next one is served over another.
 *
 * @remarks
 * The pool, pg and Kysely are the real ones over a stand-in for the server's end of the wire; the clock is the test's.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import pg from 'pg';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { LostAnswerError, StoreAwayError } from '../../src/application/ports.ts';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { migrateAt } from '../../src/infrastructure/database/migrating.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { postgresWire } from '../postgresWire.ts';

/** How long a statement may stay without an answer, in milliseconds. */
const SILENT_MS = 70_000;

/** Where the database of the wire is. */
const AT = 'postgresql://acme@127.0.0.1/acme';

/** The database of the wire. */
const opened = (): Kysely<Database> => connect(AT);

/** A statement with no values, as a request makes one. */
const ask = (db: Kysely<Database>, text = 'SELECT 1'): Promise<unknown> => sql.raw(text).execute(db);

/** What was asked ends with: its error, null while there is none. */
function endOf(asking: Promise<unknown>): () => unknown {
  let ended: unknown = null;
  const told = asking.then(
    () => null,
    (error: unknown) => error,
  );
  void told.then((end) => {
    ended = end;
  });
  return () => ended;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('a connection whose limits are never answered is closed after five seconds, and no place stays taken', async () => {
  const wire = postgresWire((text, connection) => text.startsWith('SET') && connection <= 4);
  const db = opened();
  const ends = [1, 2, 3, 4].map(() => endOf(ask(db)));
  await vi.advanceTimersByTimeAsync(4_999);
  const before = ends.map((end) => end());
  await vi.advanceTimersByTimeAsync(1);
  const told = ends.map((end) => end() instanceof StoreAwayError);
  await ask(db, 'SELECT 2');
  assert.deepEqual([before, told], [Array<null>(4).fill(null), Array<true>(4).fill(true)]);
  assert.deepEqual(
    [wire.closed.toSorted((a, b) => a - b), wire.asked.at(-1)],
    [
      [1, 2, 3, 4],
      [5, 'SELECT 2'],
    ],
  );
});

test('a statement never answered is given up a little after the server would have ended it, its connection closed', async () => {
  const wire = postgresWire((text) => text === 'SELECT 1');
  const db = opened();
  const end = endOf(ask(db));
  await vi.advanceTimersByTimeAsync(SILENT_MS - 1);
  const before = end();
  await vi.advanceTimersByTimeAsync(1);
  await ask(db, 'SELECT 2');
  assert.deepEqual([before, end() instanceof StoreAwayError, wire.closed], [null, true, [1]]);
  assert.deepEqual(wire.asked.at(-1), [2, 'SELECT 2']);
});

test('a transaction whose statement is never answered is over as soon as that is given up, nothing of it kept', async () => {
  const wire = postgresWire((text) => text === 'SELECT 1');
  const db = opened();
  const end = endOf(db.transaction().execute((trx) => ask(trx)));
  await vi.advanceTimersByTimeAsync(SILENT_MS);
  const texts = wire.asked.map(([, text]) => text);
  assert.deepEqual([end() instanceof StoreAwayError, end() instanceof LostAnswerError], [true, false]);
  assert.deepEqual([texts.slice(1), wire.closed], [['begin', 'SELECT 1'], [1]]);
});

test('a save whose keeping is never answered is told as one that may have been kept, and its connection is closed', async () => {
  const wire = postgresWire((text) => text === 'commit');
  const db = opened();
  const end = endOf(db.transaction().execute((trx) => ask(trx)));
  await vi.advanceTimersByTimeAsync(SILENT_MS);
  assert.deepEqual([end() instanceof LostAnswerError, end() instanceof StoreAwayError], [true, false]);
  assert.deepEqual([wire.asked.at(-1), wire.closed], [[1, 'commit'], [1]]);
});

test('the migrations of a start wait for an answer as long as it takes: one that fills a table is right to take long', async () => {
  const wire = postgresWire((text) => text.includes('to_regclass'));
  const end = endOf(migrateAt(AT, null));
  await vi.advanceTimersByTimeAsync(10 * SILENT_MS);
  assert.deepEqual([end(), wire.asked.length, wire.closed], [null, 2, []]);
});

test('the connections of the migrations are closed whatever came of them', async () => {
  postgresWire((text) => text.startsWith('SET'));
  const closing = vi.spyOn(pg.Pool.prototype, 'end');
  const end = endOf(migrateAt(AT, null));
  await vi.advanceTimersByTimeAsync(5000);
  assert.deepEqual([end() instanceof StoreAwayError, closing.mock.calls.length], [true, 1]);
});
