// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A one-time code of an AI client exchanged in one transaction: what it replaces ended or carried over, a grant started
 * in each workspace it lets the client into, and the first tokens kept in all of them (`domain/replacing.ts`).
 *
 * @security the workspaces a client is let into - those its code was issued for, and those the people who let it in by
 *   this code gave it before
 */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import type { AgentRights, CodePlace, Grant, IssuedToken, KeptCode } from '../../domain/access.ts';
import { replacedBy } from '../../domain/replacing.ts';
import { grantsEnded } from './agentEnds.ts';
import { personOf } from './agentTables.ts';
import { clientTurns, grantsHeld, workspacesHeld, workspacesOf } from './agentTurns.ts';
import { tellEach } from './changes.ts';
import type { Db } from './queries.ts';
import type { Database } from './schema.ts';

/** One workspace of a code as its row reads, with what every row of the code says alike. */
interface CodeRow extends Omit<KeptCode, 'redirectUri' | 'expiresAt' | 'places' | 'isUsed'>, CodePlace {
  readonly redirect_uri: string;
  readonly expires_at: number;
  readonly is_used: boolean;
}

/** The code with this digest and each workspace it is for, its rows held as told; null when none was issued. */
export async function keptCode(db: Db, digest: string, hold: RawBuilder<unknown> = sql``): Promise<KeptCode | null> {
  const { rows } = await sql<CodeRow>`SELECT c.digest, c.connection_id::text AS connection,
      c.agent_client_id::text AS client, c.redirect_uri, c.challenge, c.resource,
      extract(epoch FROM c.expires_at)::float8 AS expires_at, c.workspace_id::text AS workspace,
      CASE WHEN c.is_leaving THEN NULL ELSE c.rights END AS rights, c.agent_grant_id IS NOT NULL AS is_used,
      ${personOf('c')}
    FROM agent_codes c WHERE c.digest = ${digest} ORDER BY c.workspace_id ${hold}`.execute(db);
  const [first] = rows;
  if (first === undefined) return null;
  const { connection, client, challenge, resource, redirect_uri: redirectUri, expires_at: expiresAt } = first;
  const places = rows.map(({ workspace, rights, person }) => ({ workspace, rights, person }));
  const isUsed = rows.some((row) => row.is_used);
  return { digest, connection, client, redirectUri, challenge, resource, expiresAt, places, isUsed };
}

/** Tokens to keep for a connection, and the refresh token turned over into them; null when a code brought them. */
interface Issued {
  readonly connection: string;
  readonly tokens: readonly IssuedToken[];
  readonly from: string | null;
}

/** Keep the tokens in each workspace the connection works in: its rights in each; none when it ended. */
export async function keepTokens(
  trx: Transaction<Database>,
  { connection, tokens, from }: Issued,
): Promise<AgentRights[]> {
  const values = tokens.map((t) => sql`(${t.digest}::text, ${t.kind}::text, ${t.expiresAt}::float8)`);
  const { rows } = await sql<{ readonly rights: AgentRights }>`WITH live AS (
      SELECT id, workspace_id, rights FROM agent_grants
      WHERE connection_id = ${connection}::uuid AND revoked_at IS NULL),
    kept AS (
      INSERT INTO agent_tokens (digest, kind, expires_at, renewed_from, agent_grant_id, workspace_id)
      SELECT t.digest, t.kind, to_timestamp(t.expires_at), ${from}::text, live.id, live.workspace_id
      FROM live CROSS JOIN (VALUES ${sql.join(values)}) AS t (digest, kind, expires_at))
    SELECT rights FROM live`.execute(trx);
  return rows.map((row) => row.rights);
}

/** Start each of these grants again in this connection, as it was: the tokens of the one before are not of it. */
async function carriedOver(trx: Transaction<Database>, connection: string, grants: readonly Grant[]): Promise<void> {
  await sql`INSERT INTO agent_grants (agent_client_id, connection_id, rights, resource, created_at, last_used_at,
      person_email, person_name, workspace_id)
    SELECT agent_client_id, ${connection}::uuid, rights, resource, created_at, last_used_at, person_email,
      person_name, workspace_id
    FROM agent_grants WHERE id = ANY(${grants.map(({ id }) => id)}::uuid[])`.execute(trx);
}

/** A grant started at this moment in each workspace the code lets the client into, the code's rows then used. */
async function startGrants(trx: Transaction<Database>, code: string, at: number): Promise<void> {
  await sql`WITH started AS (
      INSERT INTO agent_grants (agent_client_id, connection_id, rights, resource, created_at, person_email,
        person_name, workspace_id)
      SELECT agent_client_id, connection_id, rights, resource, to_timestamp(${at}), person_email, person_name,
        workspace_id
      FROM agent_codes WHERE digest = ${code} AND NOT is_leaving
      RETURNING id, workspace_id)
    UPDATE agent_codes SET agent_grant_id = started.id, updated_at = now() FROM started
    WHERE agent_codes.digest = ${code} AND agent_codes.workspace_id = started.workspace_id`.execute(trx);
}

/** A code to exchange, at this moment, for these tokens. */
interface Exchange {
  readonly digest: string;
  readonly at: number;
  readonly tokens: readonly IssuedToken[];
}

/** The code, its rows held, when it lets the client in somewhere and was not exchanged; else null. */
async function openCode(trx: Transaction<Database>, digest: string, client: string): Promise<KeptCode | null> {
  await workspacesHeld(trx, workspacesOf(client));
  const code = await keptCode(trx, digest, sql`FOR UPDATE`);
  const isOpen = code?.isUsed === false && code.places.some(({ rights }) => rights !== null);
  return isOpen ? code : null;
}

/** Exchange the code inside the transaction: the client's rights in each workspace; none, changing nothing, once used. */
export async function redeemed(trx: Transaction<Database>, { digest, at, tokens }: Exchange): Promise<AgentRights[]> {
  const [client] = await clientTurns(
    trx,
    sql`SELECT agent_client_id::text AS client FROM agent_codes WHERE digest = ${digest} LIMIT 1`,
  );
  const code = client === undefined ? null : await openCode(trx, digest, client);
  if (code === null) return [];
  const { ended, carried } = replacedBy(code, await grantsHeld(trx, code.client));
  await carriedOver(trx, code.connection, carried);
  await grantsEnded(trx, ended);
  await startGrants(trx, digest, at);
  const rights = await keepTokens(trx, { connection: code.connection, tokens, from: null });
  await tellEach(trx, [...new Set([...code.places, ...ended].map(({ workspace }) => workspace))]);
  return rights;
}
