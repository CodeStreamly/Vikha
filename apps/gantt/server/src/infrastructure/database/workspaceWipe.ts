// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A workspace deleted for good with every row of its data. */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import { overTables, scopeFor } from './queries.ts';
import type { Database } from './schema.ts';
import { holdToDelete } from './workspaceRow.ts';

/**
 * Every table of a workspace's data but the workspaces themselves; the copy's own tables (the migrations, the NBU's
 * rates, the night updates, the queue's, the copy's mark) are not among them.
 */
const WORKSPACE_TABLES = [
  'finance',
  'tasks',
  'project_log',
  'projects',
  'workspace_log',
  'workspace_roles',
  'workspace_role_log',
  'cost_log',
  'cost_payments',
  'costs',
  'payment_log',
  'receipts',
  'invoices',
  'payments',
  'settings',
  'file_links',
  'agent_tokens',
  'agent_codes',
  'agent_grants',
  'agent_clients',
  'agent_key',
  'workspace_members',
] as const satisfies readonly (keyof Database)[];

/**
 * Delete the workspace and all its rows, and nothing else: in one statement, so the keys pointing at the workspace are
 * checked once they are gone, and once whoever holds the workspace's row is done.
 *
 * @remarks
 * Every save of the workspace's money holds that row (`changingKept`), so none runs beside the delete and its turn is not
 * taken here.
 */
export async function wipeRows(trx: Transaction<Database>, id: string): Promise<void> {
  const wiped = (table: keyof Database): RawBuilder<unknown> =>
    sql`DELETE FROM ${sql.table(table)} WHERE workspace_id = ${id}::uuid`;
  const all = overTables(WORKSPACE_TABLES, wiped, sql`DELETE FROM workspaces WHERE id = ${id}::uuid`);
  await holdToDelete({ db: trx, scope: scopeFor(id) });
  await all.execute(trx);
}
