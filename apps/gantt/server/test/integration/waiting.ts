// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A write held up by a transaction on a real PostgreSQL: seen to wait before the transaction goes on.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { vi } from 'vitest';
import type { Database } from '../../src/infrastructure/database/schema.ts';

/**
 * How many locks wait for the transaction this connection is in.
 *
 * @remarks
 * From `pg_locks`, which is read anew each time: `pg_stat_activity` stays as a transaction first read it.
 */
async function waitingFor(trx: Kysely<Database>): Promise<number | undefined> {
  const { rows } = await sql<{ waiting: number }>`
    SELECT count(*)::int AS waiting FROM pg_locks
    WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))`.execute(trx);
  return rows[0]?.waiting;
}

/** Wait until so many locks wait for the transaction this connection is in. */
export async function untilWaiting(trx: Kysely<Database>, count = 1): Promise<void> {
  await vi.waitFor(async () => {
    assert.equal(await waitingFor(trx), count);
  }, 5_000);
}

/** Wait until `count` statements of this database wait on a lock, asking again after each answer. */
export async function waitingOnLocks(db: Kysely<Database>, count: number): Promise<void> {
  const asked = sql<{ waiting: number }>`SELECT count(*)::int AS waiting FROM pg_locks l
    JOIN pg_stat_activity a USING (pid) WHERE NOT l.granted AND a.datname = current_database()`;
  for (let tries = 0; tries < 10_000; tries += 1) {
    const { rows } = await asked.execute(db);
    if ((rows[0]?.waiting ?? 0) >= count) return;
  }
  throw new Error(`fewer than ${String(count)} statements ever waited on a lock`);
}
