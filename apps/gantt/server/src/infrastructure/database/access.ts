// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The outside AI clients the copy let in, in the database: clients, grants, one-time codes and tokens.
 *
 * @remarks
 * A moment crosses the port as seconds since the epoch and is kept as timestamptz (`to_timestamp`, `extract(epoch)`).
 * Redeeming a code and rotating a refresh token are one conditional UPDATE each, so of two racing requests the
 * second finds the row changed (Read Committed re-checks the WHERE on the row the first wrote) and keeps nothing.
 */
import { sql, type RawBuilder } from 'kysely';
import type { AgentAccessStore } from '../../application/ports.ts';
import type { AgentClient, Grant, IssuedCode, IssuedToken, KeptCode, KeptToken } from '../../domain/access.ts';
import { DbStore, type Db } from './queries.ts';

/** Keep the tokens of a grant in `db`, in one statement. */
async function keepTokens(db: Db, tokens: readonly IssuedToken[]): Promise<void> {
  const rows = tokens.map((t) => sql`(${t.digest}, ${t.grant}::uuid, ${t.kind}, to_timestamp(${t.expiresAt}))`);
  await sql`INSERT INTO agent_tokens (digest, agent_grant_id, kind, expires_at) VALUES ${sql.join(rows)}`.execute(db);
}

/** The one row the query reads in `db`; null when there is none. */
async function onlyRow<R>(query: RawBuilder<R>, db: Db): Promise<R | null> {
  const { rows } = await query.execute(db);
  return rows[0] ?? null;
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
}

/** The clients, grants, codes and tokens in the database. */
export class DbAgentAccess extends DbStore implements AgentAccessStore {
  /** Keep a client that registered. */
  async addClient(client: AgentClient): Promise<void> {
    const uris = [...client.redirectUris];
    await this.db
      .insertInto('agent_clients')
      .values({ id: client.id, name: client.name, redirect_uris: uris })
      .execute();
  }

  /** The client with this id; null when none, or when the id is no UUID. */
  async client(id: string): Promise<AgentClient | null> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(id)) return null;
    const row = await this.db
      .selectFrom('agent_clients')
      .select(['id', 'name', 'redirect_uris'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? null : { id: row.id, name: row.name, redirectUris: row.redirect_uris };
  }

  /** Keep a code just issued, not redeemed. */
  async keepCode(code: IssuedCode): Promise<void> {
    await sql`INSERT INTO agent_codes (digest, agent_client_id, redirect_uri, challenge, resource, rights, expires_at)
      VALUES (${code.digest}, ${code.client}::uuid, ${code.redirectUri}, ${code.challenge}, ${code.resource},
        ${code.rights}, to_timestamp(${code.expiresAt}))`.execute(this.db);
  }

  /** The code with this digest and the grant it started; null when none. */
  async code(digest: string): Promise<KeptCode | null> {
    const row = await onlyRow(
      sql<CodeRow>`SELECT digest, agent_client_id::text AS client, redirect_uri, challenge,
        resource, rights, extract(epoch FROM expires_at)::float8 AS expires_at,
        agent_grant_id::text AS grant
      FROM agent_codes WHERE digest = ${digest}`,
      this.db,
    );
    if (row === null) return null;
    const { redirect_uri: redirectUri, expires_at: expiresAt, ...rest } = row;
    return { ...rest, redirectUri, expiresAt };
  }

  /** Start the grant and keep its tokens unless the code was redeemed already: false then, nothing kept. */
  async redeem(code: string, grant: Grant, tokens: readonly IssuedToken[]): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      await sql`INSERT INTO agent_grants (id, agent_client_id, rights, resource)
        VALUES (${grant.id}::uuid, ${grant.client}::uuid, ${grant.rights}, ${grant.resource})`.execute(trx);
      const taken = await sql`UPDATE agent_codes SET agent_grant_id = ${grant.id}::uuid, updated_at = now()
        WHERE digest = ${code} AND agent_grant_id IS NULL`.execute(trx);
      if (taken.numAffectedRows !== 1n) {
        await sql`DELETE FROM agent_grants WHERE id = ${grant.id}::uuid`.execute(trx);
        return false;
      }
      await keepTokens(trx, tokens);
      return true;
    });
  }

  /** The token with this digest and its grant, revoked when either is; null when none. */
  async token(digest: string): Promise<KeptToken | null> {
    const row = await onlyRow(
      sql<TokenRow>`SELECT t.kind, extract(epoch FROM t.expires_at)::float8 AS expires_at,
        (t.revoked_at IS NOT NULL OR g.revoked_at IS NOT NULL) AS is_revoked, g.id::text AS grant_id,
        g.agent_client_id::text AS client, g.rights, g.resource
      FROM agent_tokens t JOIN agent_grants g ON g.id = t.agent_grant_id
      WHERE t.digest = ${digest}`,
      this.db,
    );
    if (row === null) return null;
    const grant = { id: row.grant_id, client: row.client, rights: row.rights, resource: row.resource };
    return { kind: row.kind, expiresAt: row.expires_at, isRevoked: row.is_revoked, grant };
  }

  /** Revoke the refresh token and keep the new ones under its grant unless it was revoked: false then. */
  async rotate(refresh: string, tokens: readonly IssuedToken[]): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      const taken = await sql`UPDATE agent_tokens SET revoked_at = now(), updated_at = now()
        WHERE digest = ${refresh} AND kind = 'refresh' AND revoked_at IS NULL`.execute(trx);
      if (taken.numAffectedRows !== 1n) return false;
      await keepTokens(trx, tokens);
      return true;
    });
  }

  /** Revoke the grant with every token of it. */
  async revokeGrant(id: string): Promise<void> {
    await sql`UPDATE agent_grants SET revoked_at = now(), updated_at = now()
      WHERE id = ${id}::uuid AND revoked_at IS NULL`.execute(this.db);
  }
}
