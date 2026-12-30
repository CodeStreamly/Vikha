// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of a workspace's people and roles as the migrations make them, typed for Kysely; `schema.ts` joins them
 * into the database.
 */
import type { AccessRole } from '@vikha/domain';
import type { ColumnType, Generated } from 'kysely';

/** A jsonb column: any value read (validated by its reader), JSON text written. */
type Json = ColumnType<unknown, string, string>;

/** A column the database fills unless given. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;

/** One person in one workspace whose role or rights were set, who was invited or who left. */
interface WorkspaceMembersTable {
  id: Generated<string>;
  workspace_id: string;
  email: string;
  person: string | null;
  /** Never `owner`: the database refuses it, since the workspace's settings name the owner. */
  role: AccessRole;
  access: Json;
  state: Defaulted<'invited' | 'active' | 'left'>;
  invited_at: string | null;
  joined_at: string | null;
  left_at: string | null;
  changed_by: string | null;
  change_note: Defaulted<string>;
  created_at: Defaulted<string>;
  updated_at: string | null;
}

/** One role a workspace changed or made. */
interface WorkspaceRolesTable {
  id: Generated<string>;
  workspace_id: string;
  /** The id its members name; never `owner`, which is no role. */
  key: string;
  name: string | null;
  can: Json;
  is_client: Defaulted<boolean>;
  made_from: string | null;
  created_at: Defaulted<string>;
  updated_at: string | null;
}

/** The people and the roles of the workspaces. */
export interface MemberTables {
  workspace_members: WorkspaceMembersTable;
  workspace_roles: WorkspaceRolesTable;
}
