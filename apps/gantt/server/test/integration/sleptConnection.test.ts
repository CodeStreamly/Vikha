// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A pool of real connections whose machine slept between two queries, its timers standing still meanwhile (#235). */
import assert from 'node:assert/strict';
import pg from 'pg';
import { test } from 'vitest';
import { IDLE_MS, tellingAway } from '../../src/infrastructure/database/away.ts';
import { withDatabase } from './databases.ts';

test('the next query after a sleep runs on a connection opened anew, and the one after it on the same', async () => {
  await withDatabase(async (url) => {
    let now = 0;
    const pool = tellingAway(new pg.Pool({ connectionString: url, idleTimeoutMillis: 0 }), () => now);
    const backend = async (): Promise<number | undefined> => {
      const client = await pool.connect();
      const { rows } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid', []);
      client.release(false);
      return rows[0]?.pid;
    };
    const before = await backend();
    now += IDLE_MS;
    const after = [await backend(), await backend()];
    await pool.end();
    assert.notEqual(before, after[0]);
    assert.equal(after[0], after[1]);
  });
});
