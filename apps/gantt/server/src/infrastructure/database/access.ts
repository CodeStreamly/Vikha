// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The outside AI clients let into one workspace, in the database: the clients it keeps, and their grants there.
 *
 * @remarks
 * What acts on a client's connection as a whole, its codes and tokens too, is `agentConnections.ts`. A client given
 * other rights or disconnected tells the workspace's open pages (`changes.ts`).
 */
import { sql } from 'kysely';
import type { AgentAccessStore } from '../../application/ports.ts';
import type { AgentClient, Connection, Grant, GrantPerson } from '../../domain/access.ts';
import { codesDropped, endedOf } from './agentEnds.ts';
import { isUuid, personOf } from './agentTables.ts';
import { changing } from './changes.ts';
import { WorkspaceStore } from './queries.ts';
import { holdKept } from './workspaceRow.ts';

/** How many clients nobody let in yet a workspace keeps: whoever registers one more takes the place of the oldest. */
const MOST_WAITING = 1000;

/** A live grant's row as Settings lists it. */
interface ConnectionRow {
  readonly grant: string;
  readonly name: string;
  readonly connected_at: number;
  readonly last_used_at: number | null;
  readonly rights: 'read' | 'propose';
  readonly resource: string;
  readonly person: GrantPerson | null;
}

/** The clients and grants of one workspace in the database. */
export class DbAgentAccess extends WorkspaceStore implements AgentAccessStore {
  /**
   * Keep a client that registered; one the workspace keeps already stays as it is.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   *
   * @security anybody, with no account - of the clients nobody ever let in only the newest `MOST_WAITING` are kept;
   * one that was let in, or has a code that waits, is not touched
   */
  async addClient(client: AgentClient): Promise<void> {
    const kept = sql`WITH waiting AS (
        SELECT c.id FROM agent_clients c WHERE c.workspace_id = ${this.scope}
          AND NOT EXISTS (SELECT FROM agent_grants g WHERE g.workspace_id = ${this.scope} AND g.agent_client_id = c.id)
          AND NOT EXISTS (SELECT FROM agent_codes k WHERE k.workspace_id = ${this.scope} AND k.agent_client_id = c.id)
        ORDER BY c.created_at DESC, c.id OFFSET ${MOST_WAITING - 1}
      ), dropped AS (
        DELETE FROM agent_clients USING waiting
        WHERE agent_clients.id = waiting.id AND agent_clients.workspace_id = ${this.scope}
      )
      INSERT INTO agent_clients (id, name, redirect_uris, workspace_id)
      VALUES (${client.id}::uuid, ${client.name}, ${[...client.redirectUris]}::text[], ${this.scope})
      ON CONFLICT (workspace_id, id) DO NOTHING`;
    await this.db.transaction().execute(async (trx) => {
      await holdKept(this.in(trx));
      await kept.execute(trx);
    });
  }

  /** End the live grant with every token of it, and what a code of its person that waits would give here; false for none. */
  async revokeGrant(id: string): Promise<boolean> {
    if (!isUuid(id)) return false;
    return changing(this.in(), async (trx) => {
      const isIt = (grant: Grant): boolean => grant.id === id.toLowerCase();
      const ended = await endedOf(trx, sql`id = ${id}::uuid AND workspace_id = ${this.scope}`, isIt);
      await codesDropped(trx, ended);
      return ended.length === 1;
    });
  }

  /** Every live grant with its client's name, the first started first. */
  async connections(): Promise<Connection[]> {
    const { rows } = await sql<ConnectionRow>`SELECT g.id::text AS grant, c.name,
        extract(epoch FROM g.created_at)::float8 AS connected_at,
        extract(epoch FROM g.last_used_at)::float8 AS last_used_at, g.rights, g.resource, ${personOf('g')}
      FROM agent_grants g JOIN agent_clients c ON c.id = g.agent_client_id AND c.workspace_id = g.workspace_id
      WHERE g.revoked_at IS NULL AND g.workspace_id = ${this.scope} ORDER BY g.created_at, g.id`.execute(this.db);
    return rows.map((row) => ({
      grant: row.grant,
      name: row.name,
      connectedAt: row.connected_at,
      lastUsedAt: row.last_used_at,
      rights: row.rights,
      resource: row.resource,
      person: row.person,
    }));
  }

  /** Give the live grant these rights; false when none of this id is live, or the id is no UUID. */
  async setRights(id: string, rights: Connection['rights']): Promise<boolean> {
    if (!isUuid(id)) return false;
    const changed = await changing(this.in(), (trx) =>
      sql`UPDATE agent_grants SET rights = ${rights}, updated_at = now()
        WHERE id = ${id}::uuid AND revoked_at IS NULL AND workspace_id = ${this.scope}`.execute(trx),
    );
    return changed.numAffectedRows === 1n;
  }
}
