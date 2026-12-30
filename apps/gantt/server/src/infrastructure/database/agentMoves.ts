// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A live connection moved to another set of workspaces, in one transaction: grants ended, given other rights and
 * started, the tokens its client holds already kept in each workspace added.
 *
 * @remarks
 * What the person saw is compared with what stands once the client's turn is taken (`agentTurns.ts`), so of two moves at
 * once the second finds what the first left. Each step is one statement, whatever the number of workspaces. Only what
 * the person knows is touched; a grant somebody else gave in a workspace added is replaced, since a connection has one
 * grant in a workspace, and so is what the same client had there from the same person by another connection, as a consent
 * does. A code of the person that waits brings the client back into no workspace taken out.
 */
import { sql, type Transaction } from 'kysely';
import type { PlaceRights, PlacesMove } from '../../application/accessPorts.ts';
import type { Grant } from '../../domain/access.ts';
import { codesDropped, grantsEnded } from './agentEnds.ts';
import { worksAt } from './agentTables.ts';
import { clientTurns, grantsHeld, workspacesHeld, workspacesOf } from './agentTurns.ts';
import { tellEach } from './changes.ts';
import type { Database } from './schema.ts';

/** Whether both name the same workspaces with the same rights. */
function isSame(one: readonly PlaceRights[], other: readonly PlaceRights[]): boolean {
  const rights = new Map(other.map((place) => [place.workspace, place.rights]));
  return one.length === other.length && one.every((place) => rights.get(place.workspace) === place.rights);
}

/** Give the connection's live grants in these workspaces these rights. */
async function given(trx: Transaction<Database>, connection: string, places: readonly PlaceRights[]): Promise<void> {
  await sql`UPDATE agent_grants SET rights = asked.rights, updated_at = now()
    FROM unnest(${places.map((place) => place.workspace)}::uuid[], ${places.map((place) => place.rights)}::text[])
      AS asked (workspace_id, rights)
    WHERE connection_id = ${connection}::uuid AND agent_grants.workspace_id = asked.workspace_id
      AND revoked_at IS NULL`.execute(trx);
}

/** What the workspaces added take: each with its rights and person, the grants the connection stood by, and when. */
interface Adding {
  readonly places: readonly PlaceRights[];
  readonly asked: PlacesMove;
  readonly from: readonly string[];
}

/** Keep the connection's client in each workspace added, and start its grant there. */
async function started(trx: Transaction<Database>, { places, asked, from }: Adding): Promise<void> {
  const people = new Map(asked.known.map(({ workspace, person }) => [workspace, person]));
  const workspaces = places.map((place) => place.workspace);
  await sql`INSERT INTO agent_clients (id, name, redirect_uris, workspace_id)
    SELECT DISTINCT ON (added.id) c.id, c.name, c.redirect_uris, added.id
    FROM agent_grants g JOIN agent_clients c ON c.id = g.agent_client_id AND c.workspace_id = g.workspace_id
    CROSS JOIN unnest(${workspaces}::uuid[]) AS added (id)
    WHERE g.id = ANY(${from}::uuid[]) ORDER BY added.id
    ON CONFLICT (workspace_id, id) DO NOTHING`.execute(trx);
  await sql`INSERT INTO agent_grants (agent_client_id, connection_id, resource, rights, person_email, person_name,
      created_at, workspace_id)
    SELECT was.agent_client_id, was.connection_id, was.resource, added.rights, added.email, added.name,
      to_timestamp(${asked.at}), added.id
    FROM (SELECT agent_client_id, connection_id, resource FROM agent_grants WHERE id = ANY(${from}::uuid[]) LIMIT 1) AS was
    CROSS JOIN unnest(${workspaces}::uuid[], ${places.map((place) => place.rights)}::text[],
      ${workspaces.map((id) => people.get(id)?.email ?? null)}::text[],
      ${workspaces.map((id) => people.get(id)?.name ?? null)}::text[]) AS added (id, rights, email, name)`.execute(trx);
}

/**
 * Keep the tokens that work already in each workspace added, under the grant started there.
 *
 * @remarks
 * A refresh token turned over goes along while it still renews: its client may have lost the answer. One the workspace
 * keeps from when the client was there before moves to the new grant.
 */
async function tokensCopied(trx: Transaction<Database>, { places, asked, from }: Adding): Promise<void> {
  await sql`INSERT INTO agent_tokens (digest, kind, expires_at, renewed_from, used_at, revoked_at, agent_grant_id,
      workspace_id)
    SELECT DISTINCT ON (t.digest, g.id) t.digest, t.kind, t.expires_at, t.renewed_from, t.used_at, t.revoked_at, g.id,
      g.workspace_id
    FROM agent_tokens t CROSS JOIN agent_grants g
    WHERE t.agent_grant_id = ANY(${from}::uuid[]) AND ${worksAt(asked.at)} AND t.expires_at > to_timestamp(${asked.at})
      AND g.connection_id = ${asked.connection}::uuid AND g.revoked_at IS NULL
      AND g.workspace_id = ANY(${places.map((place) => place.workspace)}::uuid[])
    ORDER BY t.digest, g.id
    ON CONFLICT (workspace_id, digest) DO UPDATE SET agent_grant_id = excluded.agent_grant_id, updated_at = now()`.execute(
    trx,
  );
}

/** What a move changes: the grants that end, those of them the person took out, the rights given, the workspaces added. */
interface Change {
  readonly own: readonly Grant[];
  readonly ended: readonly Grant[];
  readonly out: readonly Grant[];
  readonly given: readonly PlaceRights[];
  readonly added: readonly PlaceRights[];
}

/** What the move changes of the client's live grants; null when its connection stood elsewhere than the person saw. */
function changeOf(asked: PlacesMove, live: readonly Grant[]): Change | null {
  const people = new Map(asked.known.map(({ workspace, person }) => [workspace, person.email]));
  const isTheirs = ({ workspace, person }: Grant): boolean => person !== null && people.get(workspace) === person.email;
  const own = live.filter((grant) => grant.connection === asked.connection);
  const seen = own.filter(isTheirs);
  if (own.length === 0 || !isSame(seen, asked.was)) return null;
  const stood = new Map(seen.map((grant) => [grant.workspace, grant.rights]));
  const added = asked.to.filter((place) => !stood.has(place.workspace));
  const isAdded = new Set(added.map((place) => place.workspace));
  const wanted = new Set(asked.to.map((place) => place.workspace));
  const out = seen.filter((grant) => !wanted.has(grant.workspace));
  const replaced = live.filter((grant) => isAdded.has(grant.workspace) && (own.includes(grant) || isTheirs(grant)));
  const given = asked.to.filter((place) => (stood.get(place.workspace) ?? place.rights) !== place.rights);
  return { own, ended: [...out, ...replaced], out, given, added };
}

/** The change the move makes, its rows held; null when its connection stood elsewhere or a workspace is gone. */
async function changeHeld(trx: Transaction<Database>, asked: PlacesMove): Promise<Change | null> {
  const [client] = await clientTurns(
    trx,
    sql`SELECT agent_client_id::text AS client FROM agent_grants
      WHERE connection_id = ${asked.connection}::uuid AND revoked_at IS NULL LIMIT 1`,
  );
  if (client === undefined) return null;
  const to = asked.to.map((place) => place.workspace);
  const held = await workspacesHeld(trx, sql`${workspacesOf(client)} UNION SELECT unnest(${to}::uuid[])`);
  return to.every((workspace) => held.includes(workspace)) ? changeOf(asked, await grantsHeld(trx, client)) : null;
}

/** Move the connection as asked inside the transaction; false, changing nothing, when it stood elsewhere. */
export async function moved(trx: Transaction<Database>, asked: PlacesMove): Promise<boolean> {
  const change = await changeHeld(trx, asked);
  if (change === null) return false;
  const adding = { places: change.added, asked, from: change.own.map((grant) => grant.id) };
  await grantsEnded(trx, change.ended);
  await codesDropped(trx, change.out);
  await given(trx, asked.connection, change.given);
  await started(trx, adding);
  await tokensCopied(trx, adding);
  const changed = [...change.ended, ...change.given, ...change.added].map((place) => place.workspace);
  await tellEach(trx, [...new Set(changed)]);
  return true;
}
