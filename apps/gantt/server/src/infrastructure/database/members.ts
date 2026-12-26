// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's members in the database.
 *
 * @remarks
 * One row per person whose role or rights were set, who was invited or who left, by their email, with who changed it
 * last and why. The owner is never a row: the workspace's settings name it.
 */
import { ACCESS_AREAS, workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { sql, type RawBuilder, type Transaction } from 'kysely';
import { z } from 'zod';
import type { MemberChange, MembersStore } from '../../application/ports.ts';
import { endedWithPerson } from './agentEnds.ts';
import { changing } from './changes.ts';
import { DbStore, scopeFor } from './queries.ts';
import type { Database } from './schema.ts';

/** A level of an area. */
const LEVEL = z.enum(['none', 'view', 'edit']);

/** The areas and projects changed by hand, as kept. */
const ACCESS = z
  .object({
    areas: z.partialRecord(z.enum(ACCESS_AREAS), LEVEL).optional(),
    projects: z.union([z.literal('all'), z.array(z.string())]).optional(),
  })
  .strict();

/** A row as read. */
export const MEMBER_ROW = z.object({
  email: z.string(),
  person: z.string().nullable(),
  role: z.enum(['manager', 'member', 'finance', 'client']),
  access: ACCESS,
  state: z.enum(['invited', 'active', 'left']),
});

/** What a change to a member writes. */
interface MemberRow extends Pick<WorkspaceMember, 'email' | 'person' | 'role' | 'state'> {
  readonly workspace_id: string;
  readonly access: string;
  readonly changed_by: string;
  readonly change_note: string;
  /** When they were invited, for a change that invites them. */
  readonly invited_at?: RawBuilder<string>;
}

/** The member's row in the workspace as the change keeps it, with who made it and why. */
export function memberRow(workspace: string, { member, by, note }: MemberChange): MemberRow {
  return {
    workspace_id: workspace,
    email: member.email,
    person: member.person,
    role: member.role,
    access: JSON.stringify(member.access),
    state: member.state,
    changed_by: by,
    change_note: note,
  };
}

/**
 * Keep the row in place of the one kept with its workspace and email, where that one may be replaced (`over`, any by
 * default): whether it was kept.
 */
export async function keptRow(
  trx: Transaction<Database>,
  row: MemberRow,
  over: RawBuilder<boolean> = sql<boolean>`TRUE`,
): Promise<boolean> {
  const kept = await trx
    .insertInto('workspace_members')
    .values(row)
    .onConflict((on) =>
      on
        .columns(['workspace_id', 'email'])
        .doUpdateSet({ ...row, updated_at: sql<string>`now()` })
        .where(over),
    )
    .returning('id')
    .executeTakeFirst();
  return kept !== undefined;
}

/** The members of the workspaces in the database. */
export class DbMembers extends DbStore implements MembersStore {
  /** The workspace's kept members, by email. */
  async kept(workspace: string): Promise<WorkspaceMember[]> {
    const rows = await this.db
      .selectFrom('workspace_members')
      .select(['email', 'person', 'role', 'access', 'state'])
      .where('workspace_id', '=', workspace)
      .orderBy('email')
      .execute();
    return rows.map((row) => workspaceMember(MEMBER_ROW.parse(row)));
  }

  /**
   * Keep the member in place of the one kept with their email, saying who and why.
   *
   * @remarks
   * One who left takes the AI clients they let into the workspace out of it, so joining again opens it to none of them.
   */
  async keep(workspace: string, change: MemberChange): Promise<void> {
    const row = memberRow(workspace, change);
    await changing({ db: this.db, scope: scopeFor(workspace) }, async (trx) => {
      if (row.state === 'left') await endedWithPerson(trx, workspace, row.email);
      await keptRow(trx, row);
    });
  }
}
