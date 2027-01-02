// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces each person belongs to in the database, as the rights guard lets them in.
 *
 * @remarks
 * They own it, as its settings name the owner, the owner's account or the name given back to them; their member's row is active; or its team names
 * them by their email with no row that says otherwise. Their own first is the oldest they own, else the oldest of the
 * others.
 * An email is compared in lower case, as the owner and the members' rows keep it and the team is read
 * (`domain/members.ts`). An invited member, not in yet, and one who left are not found, on the team or off it, as the
 * rights guard lets neither in.
 */
import { sql, type ExpressionBuilder, type Expression, type SelectQueryBuilder, type SqlBool } from 'kysely';
import type { Belonging } from '../../application/workspacePorts.ts';
import { DbStore, type Db } from './queries.ts';
import type { Database } from './schema.ts';

/** Whether the workspace of the row is owned by this email, lower case, the owner's own, their account's or the one of the name given back to them. */
function ownedBy(email: Expression<string>): Expression<SqlBool> {
  return sql<SqlBool>`(coalesce(workspaces.settings->>'owner' = ${email}, false)
    OR coalesce(workspaces.settings->>'ownerAccount' = ${email}, false)
    OR coalesce(workspaces.settings->>'ownerName' = ${email}, false))`;
}

/** Whether the workspace's team names this email, lower case: its settings' people, when they are a list. */
function onTeam(email: Expression<string>): Expression<SqlBool> {
  const people = sql`workspaces.settings->'team'->'person'`;
  return sql<SqlBool>`EXISTS (SELECT 1 FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(${people}) = 'array' THEN ${people} ELSE '[]'::jsonb END) AS person
    WHERE lower(person->>'email') = ${email})`;
}

/** The rows of the workspace kept for this email, lower case, in these states. */
function rowsIn(
  eb: ExpressionBuilder<Database, 'workspaces'>,
  email: Expression<string>,
  active: boolean,
): SelectQueryBuilder<Database, 'workspace_members', { email: string }> {
  return eb
    .selectFrom('workspace_members')
    .select('workspace_members.email')
    .whereRef('workspace_members.workspace_id', '=', 'workspaces.id')
    .where('workspace_members.email', '=', email)
    .where('workspace_members.state', active ? '=' : '<>', 'active');
}

/** Whether the workspace of the row is this email's: they own it, their row is active, or its team names them with no other row. */
function theirs(eb: ExpressionBuilder<Database, 'workspaces'>, email: Expression<string>): Expression<SqlBool> {
  const named = eb.and([onTeam(email), eb.not(eb.exists(rowsIn(eb, email, false)))]);
  return eb.or([ownedBy(email), eb.exists(rowsIn(eb, email, true)), named]);
}

/** The workspace with this id when it is this email's, lower case, as a query. */
export function belongingTo(
  db: Db,
  id: string,
  email: Expression<string>,
): SelectQueryBuilder<Database, 'workspaces', { id: string }> {
  return db
    .selectFrom('workspaces')
    .select('workspaces.id')
    .where('workspaces.id', '=', id)
    .where((eb) => theirs(eb, email));
}

/** The workspaces people belong to, read from the workspaces, their teams and their members. */
export class DbBelonging extends DbStore implements Belonging {
  /** Every workspace the person belongs to, by id: the ones they own first, each group the oldest first. */
  async allOf(email: string): Promise<string[]> {
    const wanted = sql<string>`${email.toLowerCase()}`;
    const rows = await this.db
      .selectFrom('workspaces')
      .select('workspaces.id')
      .where((eb) => theirs(eb, wanted))
      .orderBy(ownedBy(wanted), 'desc')
      .orderBy('workspaces.created_at')
      .orderBy('workspaces.id')
      .execute();
    return rows.map((row) => row.id);
  }

  /** Whether the person belongs to the workspace with this id, by the very condition that lists them all. */
  async isIn(id: string, email: string): Promise<boolean> {
    const found = await belongingTo(this.db, id, sql<string>`${email.toLowerCase()}`).executeTakeFirst();
    return found !== undefined;
  }
}
