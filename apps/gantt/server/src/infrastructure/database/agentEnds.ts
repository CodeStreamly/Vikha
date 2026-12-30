// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The ends of an AI client's grants in the database: of a connection, of one grant, and of all a person who has no way
 * into a workspace any more let in there.
 *
 * @remarks
 * When a person ends a grant, a code of the same client and person that waits to be exchanged says nothing of that
 * workspace any more, so the exchange does not bring the client back; when they end a whole connection, every such code
 * goes, whichever workspaces it names. A connection ended for a secret sent twice leaves the codes alone: one may be a
 * sign-in under way.
 *
 * @security the end of a client's access - in the workspaces of the grants the caller names, for their person
 */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import type { Grant } from '../../domain/access.ts';
import { clientTurns, grantsHeld, workspacesHeld, workspacesOf } from './agentTurns.ts';
import { belongingTo } from './belonging.ts';
import type { Database } from './schema.ts';

/** What a grant that ends is found by, and the codes of its client and person. */
type Ending = Pick<Grant, 'id' | 'client' | 'workspace' | 'person'>;

/** These grants as the rows `ended`: the id, the client, the workspace and the person's email of each. */
function rowsOf(grants: readonly Ending[]): RawBuilder<unknown> {
  return sql`unnest(${grants.map(({ id }) => id)}::uuid[], ${grants.map(({ client }) => client)}::uuid[],
      ${grants.map(({ workspace }) => workspace)}::uuid[], ${grants.map(({ person }) => person?.email ?? null)}::text[])
    AS ended (id, client, workspace_id, email)`;
}

/** End these grants: every token of them stops working. */
export async function grantsEnded(trx: Transaction<Database>, grants: readonly Ending[]): Promise<void> {
  await sql`UPDATE agent_grants SET revoked_at = now(), updated_at = now() FROM ${rowsOf(grants)}
    WHERE agent_grants.id = ended.id AND agent_grants.workspace_id = ended.workspace_id`.execute(trx);
}

/** Drop every code of the clients and people of these grants not exchanged yet, whichever workspaces it names. */
export async function codesOfPeopleDropped(
  trx: Transaction<Database>,
  grants: readonly Ending[],
  where = sql`TRUE`,
): Promise<void> {
  await sql`DELETE FROM agent_codes USING ${rowsOf(grants)}
    WHERE agent_codes.agent_client_id = ended.client AND agent_codes.person_email IS NOT DISTINCT FROM ended.email
      AND agent_codes.agent_grant_id IS NULL AND ${where}`.execute(trx);
}

/** Take the workspace of each of these grants out of the codes of its client and person not exchanged yet. */
export function codesDropped(trx: Transaction<Database>, grants: readonly Ending[]): Promise<void> {
  return codesOfPeopleDropped(trx, grants, sql`agent_codes.workspace_id = ended.workspace_id`);
}

/** End the live grants this tells of the client of the live grant this condition finds: those ended. */
export async function endedOf(
  trx: Transaction<Database>,
  found: RawBuilder<unknown>,
  is: (grant: Grant) => boolean,
): Promise<readonly Grant[]> {
  const [client] = await clientTurns(
    trx,
    sql`SELECT agent_client_id::text AS client FROM agent_grants WHERE revoked_at IS NULL AND ${found} LIMIT 1`,
  );
  if (client === undefined) return [];
  await workspacesHeld(trx, workspacesOf(client));
  const ended = (await grantsHeld(trx, client)).filter(is);
  await grantsEnded(trx, ended);
  return ended;
}

/** Take the turn of each client these people let into a workspace, or have a code for that is not exchanged yet. */
async function turnsOf(trx: Transaction<Database>, theirs: RawBuilder<unknown>): Promise<void> {
  await clientTurns(
    trx,
    sql`SELECT client FROM (
        SELECT agent_client_id::text AS client FROM agent_grants WHERE ${theirs} AND revoked_at IS NULL
        UNION SELECT agent_client_id::text FROM agent_codes WHERE ${theirs} AND agent_grant_id IS NULL) AS let_in
      ORDER BY hashtext(client)`,
  );
}

/** End every grant these people gave in a workspace, and take it out of their codes not exchanged yet. */
async function endedFor(trx: Transaction<Database>, theirs: RawBuilder<unknown>): Promise<void> {
  await sql`UPDATE agent_grants SET revoked_at = now(), updated_at = now()
    WHERE ${theirs} AND revoked_at IS NULL`.execute(trx);
  await sql`DELETE FROM agent_codes WHERE ${theirs} AND agent_grant_id IS NULL`.execute(trx);
}

/** The rows of what the person let into the workspace. */
function letInBy(workspace: string, email: string): RawBuilder<unknown> {
  return sql`workspace_id = ${workspace}::uuid AND person_email = ${email.toLowerCase()}`;
}

/** Take the turn of each client the person let into the workspace, before a change that may end them. */
export function personTurns(trx: Transaction<Database>, workspace: string, email: string): Promise<void> {
  return turnsOf(trx, letInBy(workspace, email));
}

/** End every grant the person gave in the workspace, and take the workspace out of their codes not exchanged yet. */
export async function endedWithPerson(trx: Transaction<Database>, workspace: string, email: string): Promise<void> {
  const theirs = letInBy(workspace, email);
  await workspacesHeld(trx, sql`SELECT ${workspace}::uuid`);
  await endedFor(trx, theirs);
}

/**
 * Change who belongs to the workspace, and end there, as {@link endedWithPerson} does, what each person who belongs to it
 * no more let in: what the change answers.
 *
 * @remarks
 * The turns of all its clients come before the change, which holds the workspace's row. A grant that names nobody stays:
 * it is the owner's, on a copy without sign-in.
 */
export async function endedWithoutWay<T>(
  trx: Transaction<Database>,
  workspace: string,
  change: () => Promise<T>,
): Promise<T> {
  const theirs = sql`workspace_id = ${workspace}::uuid AND person_email IS NOT NULL`;
  await turnsOf(trx, theirs);
  const changed = await change();
  await endedFor(trx, sql`${theirs} AND NOT EXISTS (${belongingTo(trx, workspace, sql.ref('person_email'))})`);
  return changed;
}
