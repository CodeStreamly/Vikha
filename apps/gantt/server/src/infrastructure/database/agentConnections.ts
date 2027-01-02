// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The connections of outside AI clients over all of the copy's workspaces, in the database: each workspace keeps its
 * own row of a code, of a token and of a grant, and the rows of one connection are read and written together.
 *
 * @remarks
 * Every write takes the client's turn first, then the workspaces it touches, then its rows (`agentTurns.ts`), and reads
 * what it decides by after that. So two writes of one client take turns, the second finds all that the first left, and
 * neither waits for the other or for a workspace's delete in a circle. It takes as many statements for one workspace as
 * for twenty, and tells the open pages of each workspace it changed (`changes.ts`); a new token, and a client's calls,
 * tell nobody.
 *
 * @security every row of a connection - found by the digest of a secret its client holds, or by a grant the caller proved
 */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import type { AgentConnections, PersonIn, PlacesMove } from '../../application/accessPorts.ts';
import type {
  AgentClient,
  AgentRights,
  Grant,
  IssuedCode,
  IssuedToken,
  KeptCode,
  KeptToken,
  UsedGrant,
} from '../../domain/access.ts';
import { codesOfPeopleDropped, endedOf } from './agentEnds.ts';
import { keepTokens, keptCode, redeemed } from './agentExchange.ts';
import { moved } from './agentMoves.ts';
import { GRANT_COLUMNS, grantOf, isUuid, windowAt, worksAt } from './agentTables.ts';
import { clientTurns, workspacesHeld, workspacesOf } from './agentTurns.ts';
import { tellEach } from './changes.ts';
import { DbStore } from './queries.ts';
import type { Database } from './schema.ts';

/** The seconds the last call kept stands for: a client calls many times in a row, and its page tells the day and the minute. */
const MARKED_EVERY = 60;

/** A token of one grant as its row reads, and whether it works for that grant still. */
interface TokenRow extends Grant {
  readonly kind: KeptToken['kind'];
  readonly expires_at: number;
  readonly is_used: boolean;
  readonly is_live: boolean;
}

/** Take the turn of the client this token is of: its id; none when nobody issued it. */
async function turnOf(trx: Transaction<Database>, digest: string): Promise<string | undefined> {
  const [client] = await clientTurns(
    trx,
    sql`SELECT g.agent_client_id::text AS client FROM agent_grants g
      JOIN agent_tokens t ON t.agent_grant_id = g.id AND t.workspace_id = g.workspace_id
      WHERE t.digest = ${digest} LIMIT 1`,
  );
  return client;
}

/**
 * Turn the refresh token over at this moment: whether it worked.
 *
 * @remarks
 * After the window what it was turned into before is over first, in every workspace, one added since included; then the
 * window opens again, so the other windows of the client that wake beside this one renew too.
 */
async function turned(trx: Transaction<Database>, refresh: string, at: number): Promise<boolean> {
  await sql`UPDATE agent_tokens lost SET revoked_at = to_timestamp(${at}), updated_at = now()
    WHERE lost.renewed_from = ${refresh} AND lost.used_at IS NULL AND lost.revoked_at IS NULL AND EXISTS (
      SELECT FROM agent_tokens t WHERE t.digest = ${refresh} AND t.used_at <= ${windowAt(at)} AND ${worksAt(at)})`.execute(
    trx,
  );
  const taken = await sql`UPDATE agent_tokens t SET revoked_at = coalesce(t.revoked_at, to_timestamp(${at})),
      used_at = CASE WHEN t.used_at > ${windowAt(at)} THEN t.used_at ELSE to_timestamp(${at}) END, updated_at = now()
    WHERE t.digest = ${refresh} AND t.kind = 'refresh' AND ${worksAt(at)}`.execute(trx);
  return taken.numAffectedRows !== 0n;
}

/** The connections, codes and tokens of outside AI clients in the database. */
export class DbAgentConnections extends DbStore implements AgentConnections {
  /** The client with this id as any workspace keeps it; null when none does, or when the id is no UUID. */
  async client(id: string): Promise<AgentClient | null> {
    if (!isUuid(id)) return null;
    const row = await this.db
      .selectFrom('agent_clients')
      .select(['id', 'name', 'redirect_uris'])
      .where('id', '=', id)
      .limit(1)
      .executeTakeFirst();
    return row === undefined ? null : { id: row.id, name: row.name, redirectUris: row.redirect_uris };
  }

  /** Keep a code just issued, not redeemed, a row in each workspace it is for, where its client is kept too. */
  async keepCode(client: AgentClient, code: IssuedCode): Promise<void> {
    const clients = code.places.map(
      ({ workspace }) =>
        sql`(${client.id}::uuid, ${client.name}, ${[...client.redirectUris]}::text[], ${workspace}::uuid)`,
    );
    const rows = code.places.map(
      ({ workspace, rights, person }) => sql`(${code.digest}, ${code.connection}::uuid, ${client.id}::uuid,
        ${code.redirectUri}, ${code.challenge}, ${code.resource}, ${rights ?? 'read'}, ${rights === null},
        to_timestamp(${code.expiresAt}), ${person?.email ?? null}, ${person?.name ?? null}, ${workspace}::uuid)`,
    );
    await this.db.transaction().execute(async (trx) => {
      await sql`INSERT INTO agent_clients (id, name, redirect_uris, workspace_id) VALUES ${sql.join(clients)}
        ON CONFLICT (workspace_id, id) DO NOTHING`.execute(trx);
      await sql`INSERT INTO agent_codes (digest, connection_id, agent_client_id, redirect_uri, challenge, resource,
        rights, is_leaving, expires_at, person_email, person_name, workspace_id) VALUES ${sql.join(rows)}`.execute(trx);
    });
  }

  /** The code with this digest and each workspace it is for; null when none was issued. */
  async code(digest: string): Promise<KeptCode | null> {
    return keptCode(this.db, digest);
  }

  /** Let the client into the workspaces of the code with its first tokens, unless it was redeemed: none then. */
  async redeem(digest: string, at: number, tokens: readonly IssuedToken[]): Promise<AgentRights[]> {
    return this.db.transaction().execute((trx) => redeemed(trx, { digest, at, tokens }));
  }

  /** The token with this digest and each grant it works for still; null when none was issued. */
  async token(digest: string, at: number): Promise<KeptToken | null> {
    const { rows } = await sql<TokenRow>`SELECT t.kind, extract(epoch FROM t.expires_at)::float8 AS expires_at,
        t.used_at IS NOT NULL AS is_used, ${worksAt(at)} AND g.revoked_at IS NULL AS is_live, ${GRANT_COLUMNS}
      FROM agent_tokens t JOIN agent_grants g ON g.id = t.agent_grant_id AND g.workspace_id = t.workspace_id
      WHERE t.digest = ${digest} ORDER BY g.created_at, g.workspace_id`.execute(this.db);
    const [first] = rows;
    if (first === undefined) return null;
    const grants = rows.filter((row) => row.is_live).map(grantOf);
    const { kind, expires_at: expiresAt, is_used: isUsed, connection, client, resource } = first;
    return { kind, expiresAt, isUsed, connection, client, resource, grants };
  }

  /** Turn the refresh token over and keep the new ones wherever its connection works, if it still works: none if not. */
  async rotate(refresh: string, tokens: readonly IssuedToken[], at: number): Promise<AgentRights[]> {
    return this.db.transaction().execute(async (trx) => {
      const client = await turnOf(trx, refresh);
      if (client === undefined) return [];
      await workspacesHeld(trx, workspacesOf(client));
      const { rows } = await sql<{ readonly connection: string }>`SELECT g.connection_id::text AS connection
        FROM agent_grants g JOIN agent_tokens t ON t.agent_grant_id = g.id AND t.workspace_id = g.workspace_id
        WHERE t.digest = ${refresh} ORDER BY g.workspace_id, g.id FOR UPDATE OF g`.execute(trx);
      const [first] = rows;
      if (first === undefined || !(await turned(trx, refresh, at))) return [];
      return keepTokens(trx, { connection: first.connection, tokens, from: refresh });
    });
  }

  /** The access token called for the first time, in whichever workspace; one that is over by now stays so. */
  async arrived(access: string, at: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await turnOf(trx, access);
      await sql`UPDATE agent_tokens SET used_at = to_timestamp(${at}), updated_at = now()
        WHERE digest = ${access} AND used_at IS NULL AND revoked_at IS NULL`.execute(trx);
    });
  }

  /** End every live grant of the connection, and tell each workspace it worked in; a code that waits stays. */
  async end(connection: string): Promise<void> {
    await this.#ended(connection, () => Promise.resolve());
  }

  /** End the connection as its person asks, and drop every code of theirs for the client that waits. */
  async disconnect(connection: string): Promise<void> {
    await this.#ended(connection, codesOfPeopleDropped);
  }

  /** A token called for this grant at this moment: kept unless one of the minute before is. */
  async used({ id, workspace }: Pick<Grant, 'id' | 'workspace'>, at: number): Promise<void> {
    await sql`UPDATE agent_grants SET last_used_at = to_timestamp(${at})
      WHERE id = ${id}::uuid AND workspace_id = ${workspace}::uuid
        AND (last_used_at IS NULL OR last_used_at <= to_timestamp(${at - MARKED_EVERY}))`.execute(this.db);
  }

  /** Every live grant of this client, the first started first. */
  async ofClient(client: string): Promise<Grant[]> {
    return this.#live(sql`g.agent_client_id = ${client}::uuid`);
  }

  /** Every live grant of the connections these grants are of, the first started first; an id that is no UUID is of none. */
  async beside(grants: readonly string[]): Promise<Grant[]> {
    return this.#live(sql`g.connection_id IN (
      SELECT connection_id FROM agent_grants WHERE id = ANY(${grants.filter(isUuid)}::uuid[]))`);
  }

  /** Every live grant of the connections one of these people has a live grant of in their workspace, with its client. */
  async letInBy(people: readonly PersonIn[]): Promise<UsedGrant[]> {
    const [workspaces, emails] = [people.map(({ workspace }) => workspace), people.map(({ email }) => email)];
    const { rows } = await sql<UsedGrant>`SELECT ${GRANT_COLUMNS}, c.name,
        extract(epoch FROM g.last_used_at)::float8 AS "lastUsedAt"
      FROM agent_grants g JOIN agent_clients c ON c.id = g.agent_client_id AND c.workspace_id = g.workspace_id
      WHERE g.revoked_at IS NULL AND g.connection_id IN (
        SELECT given.connection_id FROM agent_grants given
          JOIN unnest(${workspaces}::uuid[], ${emails}::text[]) AS known(workspace_id, email)
            ON known.workspace_id = given.workspace_id AND known.email = given.person_email
          WHERE given.revoked_at IS NULL)
      ORDER BY g.created_at, g.workspace_id, g.id`.execute(this.db);
    return rows;
  }

  /** Move the live connection to this set of workspaces; false, changing nothing, when it stood elsewhere. */
  async move(asked: PlacesMove): Promise<boolean> {
    return this.db.transaction().execute((trx) => moved(trx, asked));
  }

  /** End the connection's live grants, do this with them too, and tell each workspace. */
  async #ended(
    connection: string,
    also: (trx: Transaction<Database>, ended: readonly Grant[]) => Promise<void>,
  ): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const isOf = (grant: Grant): boolean => grant.connection === connection;
      const ended = await endedOf(trx, sql`connection_id = ${connection}::uuid`, isOf);
      await also(trx, ended);
      await tellEach(
        trx,
        ended.map(({ workspace }) => workspace),
      );
    });
  }

  /** The live grants this condition finds, the first started first. */
  async #live(which: RawBuilder<unknown>): Promise<Grant[]> {
    const { rows } = await sql<Grant>`SELECT ${GRANT_COLUMNS} FROM agent_grants g
      WHERE g.revoked_at IS NULL AND ${which} ORDER BY g.created_at, g.workspace_id, g.id`.execute(this.db);
    return rows;
  }
}
