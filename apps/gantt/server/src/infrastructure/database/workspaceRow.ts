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
import { sql } from 'kysely';
import type { In } from './queries.ts';

/** Whether the workspace is kept, and it stays so until this transaction ends; other writes go on beside it. */
export async function holdWorkspace({ db, scope }: In): Promise<boolean> {
  const { rows } = await sql`SELECT id FROM workspaces WHERE id = ${scope} FOR KEY SHARE`.execute(db);
  return rows.length > 0;
}

/** Take the turn of a change of who is in the workspace, until this transaction ends; other writes go on beside it. */
export async function takeMembersTurn({ db, scope }: In): Promise<void> {
  await sql`SELECT id FROM workspaces WHERE id = ${scope} FOR NO KEY UPDATE`.execute(db);
}

/** Hold the workspace for its delete: once whoever holds it is done, nobody else does until this transaction ends. */
export async function holdToDelete({ db, scope }: In): Promise<void> {
  await sql`SELECT id FROM workspaces WHERE id = ${scope} FOR UPDATE`.execute(db);
}
