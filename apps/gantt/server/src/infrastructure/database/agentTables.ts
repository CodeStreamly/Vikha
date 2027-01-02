// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agents' tables, as the migrations make them, typed for Kysely.
 *
 * @remarks
 * The workspaces' agent keys, the outside AI clients with their grants, codes and tokens and the links to a file they
 * are given; `schema.ts` joins them into the database. A grant is read the same way over one workspace and over all of
 * the copy's: a moment as seconds since the epoch, a person as one JSON object.
 */
import { sql, type ColumnType, type Generated, type RawBuilder } from 'kysely';
import { RENEWED_AGAIN_SECONDS, type Grant, type GrantPerson } from '../../domain/access.ts';
import type { ChangingColumns } from './updateTables.ts';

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

/** What a person allowed a client in a workspace: its rights there on the MCP entry, until revoked. */
interface AgentGrantsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: string;
  agent_client_id: string;
  /** The connection it is of: the grants of a client let into several workspaces at once share it (#770). */
  connection_id: Generated<string>;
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

/** A workspace of a one-time code, as its SHA-256: once exchanged it starts a grant there, or ends the client's. */
interface AgentCodesTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: Generated<string>;
  digest: string;
  agent_client_id: string;
  /** The connection the code starts, the same in each of its workspaces. */
  connection_id: Generated<string>;
  /** Whether the client leaves the workspace: its rights are given to nobody then. */
  is_leaving: Defaulted<boolean>;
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

/** An access or a refresh token of a grant, as its SHA-256: the same in each workspace of the connection. */
interface AgentTokensTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: Generated<string>;
  digest: string;
  agent_grant_id: string;
  kind: 'access' | 'refresh';
  expires_at: string;
  /** The refresh token turned over into it, as its SHA-256; null for one a code brought. */
  renewed_from: Defaulted<string | null>;
  /** When an access token first called, or when the `RENEWED_AGAIN_SECONDS` of a refresh token turned over began. */
  used_at: Defaulted<string | null>;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string | null>;
  revoked_at: Defaulted<string | null>;
}

/** A link to a file of the data an agent was given, as the SHA-256 of its secret: it gives the file once. */
interface FileLinksTable extends ChangingColumns {
  digest: string;
  file_of: 'workspace' | 'project' | 'everything';
  /** The project's id, for a file of one alone. */
  project: string | null;
  /** The client's grant it was asked for through; null for the workspace's key, kept as its SHA-256 beside. */
  agent_grant_id: string | null;
  key_digest: string | null;
  expires_at: string;
  used_at: string | null;
  /** The moment of the file of everything it gave; null for any other file, and until it is given. */
  dump_at: string | null;
}

/** The agents' tables: the workspaces' keys, the clients, their grants, codes and tokens, and the links they are given. */
export interface AgentTables {
  agent_key: AgentKeyTable;
  agent_clients: AgentClientsTable;
  agent_grants: AgentGrantsTable;
  agent_codes: AgentCodesTable;
  agent_tokens: AgentTokensTable;
  file_links: FileLinksTable;
}

/** Whether the text is a UUID, the form every id in these tables has. */
export function isUuid(text: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(text);
}

/** The person a code or a grant of this alias names, read as one `person` column: an object, or null for nobody. */
export function personOf(alias: 'c' | 'g'): RawBuilder<GrantPerson | null> {
  const [email, name] = [sql.ref(`${alias}.person_email`), sql.ref(`${alias}.person_name`)];
  return sql<GrantPerson | null>`CASE WHEN ${email} IS NULL THEN NULL
    ELSE json_build_object('email', ${email}, 'name', ${name}) END AS person`;
}

/** The columns of a grant, of the table read as `g`. */
export const GRANT_COLUMNS = sql`g.id::text AS id, g.workspace_id::text AS workspace,
  g.connection_id::text AS connection, g.agent_client_id::text AS client, g.rights, g.resource,
  extract(epoch FROM g.created_at)::float8 AS "connectedAt", ${personOf('g')}`;

/** The moment before which a refresh token turned over renews only what never reached its client. */
export const windowAt = (at: number): RawBuilder<unknown> => sql`to_timestamp(${at - RENEWED_AGAIN_SECONDS})`;

/** Whether the token `t` works at this moment: not over, or turned over only just, or into tokens none of which was used. */
export function worksAt(at: number): RawBuilder<boolean> {
  return sql`(t.revoked_at IS NULL OR t.used_at > ${windowAt(at)} OR (t.used_at IS NOT NULL AND NOT EXISTS (
    SELECT FROM agent_tokens next WHERE next.renewed_from = t.digest AND next.used_at IS NOT NULL)))`;
}

/** The grant alone, of a row that reads more beside it. */
export function grantOf({ id, workspace, connection, client, rights, resource, connectedAt, person }: Grant): Grant {
  return { id, workspace, connection, client, rights, resource, connectedAt, person };
}
