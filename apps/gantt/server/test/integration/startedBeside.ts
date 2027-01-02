// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A call started while another transaction holds what it needs, and whether it waited for that transaction. */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The server process this transaction runs in. */
async function processOf(trx: Kysely<Database>): Promise<number> {
  const { rows } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(trx);
  return rows[0]?.pid ?? assert.fail('a transaction runs in no process');
}

/**
 * Resolves once a caller waits for a lock this process holds, of a row or an advisory one, or once `isOver` says the
 * call awaited is over already.
 */
async function untilLockWaited(db: Kysely<Database>, holder: number, isOver: () => boolean): Promise<void> {
  if (isOver()) return;
  const { rows } = await sql<{ isWaiting: boolean }>`
    SELECT exists(SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
      AND ${holder}::int = ANY(pg_blocking_pids(pid))) AS "isWaiting"`.execute(db);
  if (rows[0]?.isWaiting !== true) await untilLockWaited(db, holder, isOver);
}

/** A call started beside another transaction: its answer, and whether it waited on a lock that transaction held. */
interface StartedCall<T> {
  readonly done: Promise<T>;
  readonly hasWaited: boolean;
}

/**
 * Starts the call while another transaction holds what `hold` takes, and commits that once the call waits on a lock or is over;
 * the call's answer, wrapped so it is awaited only after the commit.
 */
export async function startedBeside<T>(
  db: Kysely<Database>,
  hold: (trx: Kysely<Database>) => Promise<unknown>,
  call: () => Promise<T>,
): Promise<StartedCall<T>> {
  let isOver = false;
  return await db.transaction().execute(async (trx) => {
    await hold(trx);
    const done = call().finally(() => {
      isOver = true;
    });
    await untilLockWaited(db, await processOf(trx), () => isOver);
    return { done, hasWaited: !isOver };
  });
}

/** Starts the call while another transaction holds the workspaces' lock and keeps Acme as the copy's first. */
export function whileAcmeIsKept<T>(db: Kysely<Database>, call: () => Promise<T>): Promise<StartedCall<T>> {
  const settings = JSON.stringify(makeWorkspaceSettings());
  const keepAcme = async (trx: Kysely<Database>): Promise<void> => {
    await sql`SELECT pg_advisory_xact_lock(hashtext('workspaces'))`.execute(trx);
    await sql`WITH acme AS (
        INSERT INTO workspaces (name, address, settings) VALUES ('Acme', 'acme', ${settings}::jsonb) RETURNING id)
      INSERT INTO copy_marks (first_workspace_id) SELECT id FROM acme`.execute(trx);
  };
  return startedBeside(db, keepAcme, call);
}
