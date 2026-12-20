// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each person's own first workspace in the database: the oldest they own, as its settings name the owner, else the
 * oldest where their member's row is active.
 *
 * @remarks
 * An email is compared in lower case, as the owner and the members' rows keep it. An invited member, not in yet, and
 * one who left are not found, as the rights guard lets neither in (`domain/members.ts`).
 */
import { sql, type ExpressionBuilder, type SqlBool, type Expression } from 'kysely';
import type { Belonging } from '../../application/workspacePorts.ts';
import { DbStore } from './queries.ts';
import type { Database } from './schema.ts';

/** Whether the workspace of the row is owned by this email, lower case. */
function ownedBy(email: string): Expression<SqlBool> {
  return sql<SqlBool>`coalesce(workspaces.settings->>'owner' = ${email}, false)`;
}

/** Whether the workspace of the row is this email's, lower case: they own it or are an active member of it. */
function theirs(eb: ExpressionBuilder<Database, 'workspaces'>, email: string): Expression<SqlBool> {
  const row = eb
    .selectFrom('workspace_members')
    .select('workspace_members.email')
    .whereRef('workspace_members.workspace_id', '=', 'workspaces.id')
    .where('workspace_members.email', '=', email)
    .where('workspace_members.state', '=', 'active');
  return eb.or([ownedBy(email), eb.exists(row)]);
}

/** Each person's own first workspace, read from the workspaces and their members. */
export class DbBelonging extends DbStore implements Belonging {
  /** The person's first workspace: the oldest they own, else the oldest they are an active member of; null for none. */
  async firstOf(email: string): Promise<string | null> {
    const wanted = email.toLowerCase();
    const row = await this.db
      .selectFrom('workspaces')
      .select('workspaces.id')
      .where((eb) => theirs(eb, wanted))
      .orderBy(ownedBy(wanted), 'desc')
      .orderBy('workspaces.created_at')
      .orderBy('workspaces.id')
      .executeTakeFirst();
    return row?.id ?? null;
  }
}
