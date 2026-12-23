// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The outside AI clients the copy let in, in the database: clients, grants, one-time codes and tokens.
 *
 * @remarks
 * A moment crosses the port as seconds since the epoch and is kept as timestamptz (`to_timestamp`, `extract(epoch)`).
 * Redeeming a code and rotating a refresh token are one conditional UPDATE each, so of two racing requests the
 * second finds the row changed (Read Committed re-checks the WHERE on the row the first wrote) and keeps nothing.
 * A client let in, given other rights or disconnected tells the workspace's open pages (`changes.ts`); its calls do not.
 */
import { sql, type RawBuilder } from 'kysely';
import type { AgentAccessStore } from '../../application/ports.ts';
import type {
  AgentClient,
  Connection,
  Grant,
  GrantPerson,
  IssuedCode,
  IssuedToken,
  KeptCode,
  KeptToken,
} from '../../domain/access.ts';
import { changing } from './changes.ts';
import { withinWorkspace, WorkspaceStore, type In } from './queries.ts';

/** Keep the tokens of a grant in `db`, in the workspace, in one statement. */
async function keepTokens({ db, scope }: In, tokens: readonly IssuedToken[]): Promise<void> {
  const rows = tokens.map(
    (t) => sql`(${t.digest}, ${t.grant}::uuid, ${t.kind}, to_timestamp(${t.expiresAt}), ${scope})`,
  );
  await sql`INSERT INTO agent_tokens (digest, agent_grant_id, kind, expires_at, workspace_id) VALUES ${sql.join(rows)}`.execute(
    db,
  );
}

/** The one row the query reads in `db`; null when there is none. */
async function onlyRow<R>(query: RawBuilder<R>, db: In['db']): Promise<R | null> {
  const { rows } = await query.execute(db);
  return rows[0] ?? null;
}

/** The person a code or a grant of this alias names, read as one `person` column: an object, or null for nobody. */
function personOf(alias: 'agent_codes' | 'g'): RawBuilder<GrantPerson | null> {
  const [email, name] = [sql.ref(`${alias}.person_email`), sql.ref(`${alias}.person_name`)];
  return sql<GrantPerson | null>`CASE WHEN ${email} IS NULL THEN NULL
    ELSE json_build_object('email', ${email}, 'name', ${name}) END AS person`;
}

/** Whether the text is a UUID, the form every id in these tables has. */
function isUuid(text: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(text);
}

/** A code's row as read. */
interface CodeRow {
  readonly digest: string;
  readonly client: string;
  readonly redirect_uri: string;
  readonly challenge: string;
  readonly resource: string;
  readonly rights: 'read' | 'propose';
  readonly expires_at: number;
  readonly grant: string | null;
  readonly person: GrantPerson | null;
}

/** A token's row as read, with its grant. */
interface TokenRow {
  readonly kind: 'access' | 'refresh';
  readonly expires_at: number;
  readonly is_revoked: boolean;
  readonly grant_id: string;
  readonly client: string;
  readonly rights: 'read' | 'propose';
  readonly resource: string;
  readonly connected_at: number;
  readonly person: GrantPerson | null;
}

/** A token as its row reads, with its grant. */
function keptToken(row: TokenRow): KeptToken {
  const { grant_id: id, client, rights, resource, connected_at: connectedAt, person } = row;
  const grant = { id, client, rights, resource, connectedAt, person };
  return { kind: row.kind, expiresAt: row.expires_at, isRevoked: row.is_revoked, grant };
}

/** A live grant's row as Settings lists it. */
interface ConnectionRow {
  readonly grant: string;
  readonly name: string;
  readonly connected_at: number;
  readonly last_used_at: number | null;
  readonly rights: 'read' | 'propose';
  readonly person: GrantPerson | null;
}

/** The clients, grants, codes and tokens in the database. */
export class DbAgentAccess extends WorkspaceStore implements AgentAccessStore {
  /**
   * Keep a client that registered; one the workspace keeps already stays as it is.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  async addClient(client: AgentClient): Promise<void> {
    const kept = sql`INSERT INTO agent_clients (id, name, redirect_uris, workspace_id)
      VALUES (${client.id}::uuid, ${client.name}, ${[...client.redirectUris]}::text[], ${this.scope})
      ON CONFLICT (workspace_id, id) DO NOTHING`;
    await withinWorkspace(kept.execute(this.db));
  }

  /** The client with this id; null when none, or when the id is no UUID. */
  async client(id: string): Promise<AgentClient | null> {
    if (!isUuid(id)) return null;
    const row = await this.db
      .selectFrom('agent_clients')
      .select(['id', 'name', 'redirect_uris'])
      .where('id', '=', id)
      .where('workspace_id', '=', this.scope)
      .executeTakeFirst();
    return row === undefined ? null : { id: row.id, name: row.name, redirectUris: row.redirect_uris };
  }

  /**
   * Keep a code just issued, not redeemed.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  async keepCode(code: IssuedCode): Promise<void> {
    const kept = sql`INSERT INTO agent_codes (digest, agent_client_id, redirect_uri, challenge, resource, rights, expires_at,
        person_email, person_name, workspace_id)
      VALUES (${code.digest}, ${code.client}::uuid, ${code.redirectUri}, ${code.challenge}, ${code.resource},
        ${code.rights}, to_timestamp(${code.expiresAt}), ${code.person?.email ?? null},
        ${code.person?.name ?? null}, ${this.scope})`;
    await withinWorkspace(kept.execute(this.db));
  }

  /** The code with this digest and the grant it started; null when none. */
  async code(digest: string): Promise<KeptCode | null> {
    const row = await onlyRow(
      sql<CodeRow>`SELECT digest, agent_client_id::text AS client, redirect_uri, challenge,
        resource, rights, extract(epoch FROM expires_at)::float8 AS expires_at,
        agent_grant_id::text AS grant, ${personOf('agent_codes')}
      FROM agent_codes WHERE digest = ${digest} AND workspace_id = ${this.scope}`,
      this.db,
    );
    if (row === null) return null;
    const { redirect_uri: redirectUri, expires_at: expiresAt, ...rest } = row;
    return { ...rest, redirectUri, expiresAt };
  }

  /** Start the grant and keep its tokens unless the code was redeemed already: false then, nothing kept. */
  async redeem(code: string, grant: Grant, tokens: readonly IssuedToken[]): Promise<boolean> {
    return changing(this.in(), async (trx) => {
      await sql`INSERT INTO agent_grants (id, agent_client_id, rights, resource, created_at, person_email, person_name,
          workspace_id)
        VALUES (${grant.id}::uuid, ${grant.client}::uuid, ${grant.rights}, ${grant.resource},
          to_timestamp(${grant.connectedAt}), ${grant.person?.email ?? null},
          ${grant.person?.name ?? null}, ${this.scope})`.execute(trx);
      const taken = await sql`UPDATE agent_codes SET agent_grant_id = ${grant.id}::uuid, updated_at = now()
        WHERE digest = ${code} AND agent_grant_id IS NULL AND workspace_id = ${this.scope}`.execute(trx);
      if (taken.numAffectedRows !== 1n) {
        await sql`DELETE FROM agent_grants WHERE id = ${grant.id}::uuid AND workspace_id = ${this.scope}`.execute(trx);
        return false;
      }
      await keepTokens({ db: trx, scope: this.scope }, tokens);
      return true;
    });
  }

  /** The token with this digest and its grant, revoked when either is; null when none. */
  async token(digest: string): Promise<KeptToken | null> {
    const row = await onlyRow(
      sql<TokenRow>`SELECT t.kind, extract(epoch FROM t.expires_at)::float8 AS expires_at,
        (t.revoked_at IS NOT NULL OR g.revoked_at IS NOT NULL) AS is_revoked, g.id::text AS grant_id,
        g.agent_client_id::text AS client, g.rights, g.resource,
        extract(epoch FROM g.created_at)::float8 AS connected_at, ${personOf('g')}
      FROM agent_tokens t JOIN agent_grants g ON g.id = t.agent_grant_id AND g.workspace_id = t.workspace_id
      WHERE t.digest = ${digest} AND t.workspace_id = ${this.scope}`,
      this.db,
    );
    return row === null ? null : keptToken(row);
  }

  /** Revoke the refresh token and keep the new ones under its grant unless it was revoked: false then. */
  async rotate(refresh: string, tokens: readonly IssuedToken[]): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      const taken = await sql`UPDATE agent_tokens SET revoked_at = now(), updated_at = now()
        WHERE digest = ${refresh} AND kind = 'refresh' AND revoked_at IS NULL
        AND workspace_id = ${this.scope}`.execute(trx);
      if (taken.numAffectedRows !== 1n) return false;
      await keepTokens({ db: trx, scope: this.scope }, tokens);
      return true;
    });
  }

  /** Revoke the live grant with every token of it; false when none of this id is live. */
  async revokeGrant(id: string): Promise<boolean> {
    return this.#changeLive(id, sql`revoked_at = now()`);
  }

  /** Every live grant with its client's name, the first started first. */
  async connections(): Promise<Connection[]> {
    const { rows } = await sql<ConnectionRow>`SELECT g.id::text AS grant, c.name,
        extract(epoch FROM g.created_at)::float8 AS connected_at,
        extract(epoch FROM g.last_used_at)::float8 AS last_used_at, g.rights, ${personOf('g')}
      FROM agent_grants g JOIN agent_clients c ON c.id = g.agent_client_id AND c.workspace_id = g.workspace_id
      WHERE g.revoked_at IS NULL AND g.workspace_id = ${this.scope} ORDER BY g.created_at, g.id`.execute(this.db);
    return rows.map((row) => ({
      grant: row.grant,
      name: row.name,
      connectedAt: row.connected_at,
      lastUsedAt: row.last_used_at,
      rights: row.rights,
      person: row.person,
    }));
  }

  /** Give the live grant these rights; false when none of this id is live. */
  async setRights(id: string, rights: Connection['rights']): Promise<boolean> {
    return this.#changeLive(id, sql`rights = ${rights}`);
  }

  /** A token of the grant called at this moment. */
  async used(id: string, at: number): Promise<void> {
    await sql`UPDATE agent_grants SET last_used_at = to_timestamp(${at})
      WHERE id = ${id}::uuid AND workspace_id = ${this.scope}`.execute(this.db);
  }

  /** Set this on the live grant of this id; false when there is none, or the id is no UUID. */
  async #changeLive(id: string, set: RawBuilder<unknown>): Promise<boolean> {
    if (!isUuid(id)) return false;
    const changed = await changing(this.in(), (trx) =>
      sql`UPDATE agent_grants SET ${set}, updated_at = now()
        WHERE id = ${id}::uuid AND revoked_at IS NULL AND workspace_id = ${this.scope}`.execute(trx),
    );
    return changed.numAffectedRows === 1n;
  }
}
