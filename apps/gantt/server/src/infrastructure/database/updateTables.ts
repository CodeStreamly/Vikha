// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own tables, no workspace's, as the migrations make them, typed for Kysely: its updates and its sign-in;
 * and the invitations, a workspace's.
 *
 * @remarks
 * The last update started at night and the update channel chosen; the copy's own sign-in client, the accounts that
 * signed in and their sessions; `schema.ts` joins them into the database.
 */
import type { ColumnType, Generated } from 'kysely';

/** A column the database fills unless given. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;

/** The last update the copy started by itself at night, one row. */
interface NightUpdatesTable {
  id: number;
  version: string;
  started_at: string;
  updated_at: Defaulted<string>;
}

/** The copy's update channel: the last choice and who made it, one row. */
interface UpdateChannelsTable {
  id: number;
  channel: 'stable' | 'edge';
  chosen_by: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string>;
}

/** The copy's update tables by name. */
export interface UpdateTables {
  night_updates: NightUpdatesTable;
  update_channels: UpdateChannelsTable;
}

/** The copy's own sign-in client, one row. */
interface CopySignInTable {
  id: number;
  client_id: string;
  /** The secret, sealed with the copy's key. */
  sealed_secret: string;
  /** The company whose accounts alone may sign in; null for any account. */
  audience: string | null;
  set_by: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string>;
}

/** The account an address belongs to, by the provider's id for it. */
interface SignInAccountsTable {
  id: Defaulted<string>;
  sub: string;
  email: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string>;
}

/** One browser signed in: the digest of its token, and the person as the provider named them. */
interface SignInSessionsTable {
  id: Defaulted<string>;
  token_hash: string;
  sub: string;
  email: string;
  name: string;
  photo: string | null;
  hd: string | null;
  created_at: Defaulted<string>;
  expires_at: string;
}

/** The copy's sign-in tables by name. */
export interface SignInTables {
  copy_sign_in: CopySignInTable;
  sign_in_accounts: SignInAccountsTable;
  sign_in_sessions: SignInSessionsTable;
}

/** One link sent to one address into one workspace. */
interface WorkspaceInvitationsTable {
  id: Generated<string>;
  workspace_id: string;
  /** The SHA-256 of the link's token, in hex. */
  token_hash: string;
  email: string;
  name: string;
  invited_by: string;
  invited_by_name: string;
  expires_at: string;
  used_at: string | null;
  withdrawn_at: string | null;
  created_at: Defaulted<string>;
  updated_at: string | null;
}

/** The tables of the invitations. */
export interface InvitationTables {
  workspace_invitations: WorkspaceInvitationsTable;
}
