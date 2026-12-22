// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace of each credential an AI agent holds, read from the credential's own row in the database.
 *
 * @remarks
 * The one read of these tables that names no workspace: it finds which one a credential is of, by the SHA-256 the
 * credential is kept as, and gives nothing else of the row. Whether the credential still works is for that
 * workspace's own stores to say.
 *
 * @security which workspace an agent reaches - found by the credential alone, never by what the request names
 */
import { sql } from 'kysely';
import type { AgentWorkspaces, CredentialKind } from '../../application/accessPorts.ts';
import { DbStore } from './queries.ts';

/** The table each kind of credential is kept in, one row per digest. */
const TABLES = { key: 'agent_key', token: 'agent_tokens', code: 'agent_codes' } as const;

/** The workspaces of the agents' credentials in the database. */
export class DbAgentWorkspaces extends DbStore implements AgentWorkspaces {
  /** The id of the workspace the credential kept as this digest is of; null when none is kept. */
  async of(kind: CredentialKind, digest: string): Promise<string | null> {
    const { rows } = await sql<{ readonly workspace: string }>`SELECT workspace_id::text AS workspace
      FROM ${sql.table(TABLES[kind])} WHERE digest = ${digest}`.execute(this.db);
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
