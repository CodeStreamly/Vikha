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
import { sql } from 'kysely';
import { z } from 'zod';
import type { MemberChange, MembersStore } from '../../application/ports.ts';
import { changing } from './changes.ts';
import { DbStore, scopeFor } from './queries.ts';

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
const ROW = z.object({
  email: z.string(),
  person: z.string().nullable(),
  role: z.enum(['manager', 'member', 'finance', 'client']),
  access: ACCESS,
  state: z.enum(['invited', 'active', 'left']),
});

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
    return rows.map((row) => workspaceMember(ROW.parse(row)));
  }

  /** Keep the member in place of the one kept with their email, saying who and why. */
  async keep(workspace: string, { member, by, note }: MemberChange): Promise<void> {
    const row = {
      workspace_id: workspace,
      email: member.email,
      person: member.person,
      role: member.role,
      access: JSON.stringify(member.access),
      state: member.state,
      changed_by: by,
      change_note: note,
    };
    await changing({ db: this.db, scope: scopeFor(workspace) }, (trx) =>
      trx
        .insertInto('workspace_members')
        .values(row)
        .onConflict((on) =>
          on.columns(['workspace_id', 'email']).doUpdateSet({ ...row, updated_at: sql<string>`now()` }),
        )
        .execute(),
    );
  }
}
