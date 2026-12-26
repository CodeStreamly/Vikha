// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What every write of an AI client's connection takes first, in this order: the client's turn, the rows of the
 * workspaces it touches, then the client's live grants.
 *
 * @remarks
 * The turn is an advisory lock on the client, held until the transaction ends (PostgreSQL 17, 9.28.10). A statement that
 * waited for a row does not see what else the transaction it waited for wrote; the next one does (13.2.1). So whatever a
 * write decides by is read after the turn is taken. The workspaces come before their rows, as in every other write
 * (`workspaceRow.ts`): a delete of one waits for the write, or the write for the delete, and then finds it gone.
 *
 * @security every write of a connection - which of a client's grants stand is read here, for whom the caller proved
 */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import type { Grant } from '../../domain/access.ts';
import { GRANT_COLUMNS } from './agentTables.ts';
import { idsBy } from './queries.ts';
import type { Database } from './schema.ts';

/**
 * Wait for the turn of each client this query finds, and hold it until the transaction ends: their ids.
 *
 * @remarks
 * The query gives a column `client`; one that may find several gives them by `hashtext(client)`, the lock's own key.
 */
export const clientTurns = idsBy(
  (found) => sql`SELECT found.client AS id, pg_advisory_xact_lock(hashtext('agent_clients'), hashtext(found.client))
    FROM (${found}) AS found`,
);

/** The workspaces the client works in, and those a code of it not exchanged yet names, as a query. */
export function workspacesOf(client: string): RawBuilder<unknown> {
  return sql`SELECT workspace_id FROM agent_grants WHERE agent_client_id = ${client}::uuid AND revoked_at IS NULL
    UNION SELECT workspace_id FROM agent_codes WHERE agent_client_id = ${client}::uuid AND agent_grant_id IS NULL`;
}

/** Hold each workspace this query finds from being deleted until the transaction ends: those that are kept still. */
export const workspacesHeld = idsBy(
  (found) => sql`SELECT id::text AS id FROM workspaces WHERE id IN (${found}) ORDER BY workspaces.id FOR KEY SHARE`,
);

/** Every live grant of the client, held until the transaction ends. */
export async function grantsHeld(trx: Transaction<Database>, client: string): Promise<Grant[]> {
  const { rows } = await sql<Grant>`SELECT ${GRANT_COLUMNS} FROM agent_grants g
    WHERE g.agent_client_id = ${client}::uuid AND g.revoked_at IS NULL
    ORDER BY g.workspace_id, g.id FOR UPDATE`.execute(trx);
  return rows;
}
