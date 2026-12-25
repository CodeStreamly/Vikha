// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agents' tables, as the migrations make them, typed for Kysely.
 *
 * @remarks
 * The workspaces' agent keys and the outside AI clients with their grants, codes and tokens; `schema.ts` joins them
 * into the database.
 */
import type { ColumnType, Generated } from 'kysely';

/** A column the database fills unless given. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;

/** The agent key's SHA-256, one row a workspace. */
interface AgentKeyTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: number;
  digest: string;
  /** When the key was set. */
  updated_at: Defaulted<string>;
  /** Who set it (#417); null for a key from before it was recorded. */
  issued_by: Defaulted<string | null>;
}

/** An outside AI client that registered itself (#221). */
interface AgentClientsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: string;
  name: string;
  redirect_uris: string[];
  created_at: Defaulted<string>;
}

/** What a person allowed a client: its rights on the MCP entry, until revoked. */
interface AgentGrantsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: string;
  agent_client_id: string;
  rights: 'read' | 'propose';
  resource: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string | null>;
  revoked_at: Defaulted<string | null>;
  last_used_at: Defaulted<string | null>;
  /** Who allowed it (#296); null for a grant from before, which works with the owner's access. */
  person_email: Defaulted<string | null>;
  person_name: Defaulted<string | null>;
}

/** A one-time code, as its SHA-256; it starts its grant once. */
interface AgentCodesTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: Generated<string>;
  digest: string;
  agent_client_id: string;
  redirect_uri: string;
  challenge: string;
  resource: string;
  rights: 'read' | 'propose';
  expires_at: string;
  agent_grant_id: Defaulted<string | null>;
  person_email: Defaulted<string | null>;
  person_name: Defaulted<string | null>;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string | null>;
}

/** An access or a refresh token of a grant, as its SHA-256. */
interface AgentTokensTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: Generated<string>;
  digest: string;
  agent_grant_id: string;
  kind: 'access' | 'refresh';
  expires_at: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string | null>;
  revoked_at: Defaulted<string | null>;
}

/** The agents' tables: the workspaces' keys, the clients, their grants, codes and tokens. */
export interface AgentTables {
  agent_key: AgentKeyTable;
  agent_clients: AgentClientsTable;
  agent_grants: AgentGrantsTable;
  agent_codes: AgentCodesTable;
  agent_tokens: AgentTokensTable;
}
