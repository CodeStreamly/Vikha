// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's own row held to the end of a transaction, before any row of the workspace is changed in it.
 *
 * @remarks
 * A write that holds it finds out there whether the workspace is still kept, and a delete of the workspace waits for the
 * write, or the write for the delete. Each takes this row first, so of the two neither waits for a row the other holds
 * (PostgreSQL 17, Explicit Locking).
 */
import { sql, type Transaction } from 'kysely';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import { changing } from './changes.ts';
import type { In } from './queries.ts';
import type { Database } from './schema.ts';

/** Whether the workspace is kept, and it stays so until this transaction ends; other writes go on beside it. */
export async function holdWorkspace({ db, scope }: In): Promise<boolean> {
  const { rows } = await sql`SELECT id FROM workspaces WHERE id = ${scope} FOR KEY SHARE`.execute(db);
  return rows.length > 0;
}

/**
 * Hold the workspace as `holdWorkspace` does, for a write that needs it.
 *
 * @throws RefusedError in a copy that holds no workspace, or when it was deleted meanwhile.
 */
export async function holdKept(at: In): Promise<void> {
  if (!(await holdWorkspace(at))) throw new RefusedError(NO_WORKSPACE);
}

/**
 * Write what a page shows of the workspace as `changing` does, the workspace held first; what the write answers.
 *
 * @throws RefusedError in a copy that holds no workspace, or when it was deleted meanwhile, and nothing is kept.
 */
export function changingKept<T>(at: In, write: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
  return changing(at, async (trx) => {
    await holdKept({ db: trx, scope: at.scope });
    return write(trx);
  });
}

/**
 * Take the turn of a change of who is in the workspace, until this transaction ends; other writes go on beside it.
 *
 * @throws RefusedError when the workspace is not kept, or was deleted meanwhile.
 */
export async function takeMembersTurn({ db, scope }: In): Promise<void> {
  const { rows } = await sql`SELECT id FROM workspaces WHERE id = ${scope} FOR NO KEY UPDATE`.execute(db);
  if (rows.length === 0) throw new RefusedError(NO_WORKSPACE);
}

/**
 * Hold the workspace for its delete, for the delete of the example in it, or for its move to another address: once
 * whoever holds it is done, nobody else does until this transaction ends.
 */
export async function holdToDelete({ db, scope }: In): Promise<void> {
  await sql`SELECT id FROM workspaces WHERE id = ${scope} FOR UPDATE`.execute(db);
}
