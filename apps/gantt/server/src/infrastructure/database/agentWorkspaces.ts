// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace an agent key is of, read from the key's own row in the database, and the copy's oldest workspace.
 *
 * @remarks
 * It finds the workspace by the SHA-256 the key is kept as, and gives nothing else of the row. Whether the key still
 * works is for that workspace's own store to say. The workspaces of a client's token are its grants'
 * (`agentConnections.ts`).
 *
 * @security which workspace an agent key reaches - found by the key alone, never by what the request names
 */
import { sql } from 'kysely';
import type { AgentWorkspaces } from '../../application/accessPorts.ts';
import { DbStore } from './queries.ts';

/** The workspaces of the agents' keys in the database. */
export class DbAgentWorkspaces extends DbStore implements AgentWorkspaces {
  /** The id of the workspace whose agent key is kept as this digest; null when none is. */
  async of(digest: string): Promise<string | null> {
    const { rows } = await sql<{ readonly workspace: string }>`SELECT workspace_id::text AS workspace
      FROM agent_key WHERE digest = ${digest}`.execute(this.db);
    return rows[0]?.workspace ?? null;
  }

  /** The id of the copy's oldest workspace, whoever made it; null when the copy holds none. */
  async oldest(): Promise<string | null> {
    const row = await this.db
      .selectFrom('workspaces')
      .select('id')
      .orderBy('created_at')
      .orderBy('id')
      .executeTakeFirst();
    return row?.id ?? null;
  }
}
