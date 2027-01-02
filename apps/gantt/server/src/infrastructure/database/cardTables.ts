// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of what is kept on people: who is in a workspace, what each chose to be known by, the roles it has, their
 * cards, every change of one, and the notes on them.
 */
import type { CardAgreement } from '@vikha/domain';
import type { ColumnType, Generated } from 'kysely';
import type { Picture } from '../../domain/profile.ts';
import type { ChangingColumns, HistoryColumns, LogColumns, OwnedColumns } from './updateTables.ts';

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
  role: string;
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

/** One change of a role of a workspace. */
interface WorkspaceRoleLogTable extends Omit<LogColumns, 'at'>, OwnedColumns {
  /** The role's id, as `workspace_roles.key`. */
  role: string;
  /** The role before the change, as JSON; null on the line that made it. */
  role_before: ColumnType<unknown, string | null, never>;
  /** The role that those who had a removed one got. */
  moved_to: string | null;
  /** The addresses of those who had a removed role, as JSON; null on any other line. */
  holders: ColumnType<unknown, string | null, never>;
}

/** The card of one person as it stands now. */
interface PersonCardsTable extends ChangingColumns {
  person: string;
  role: string;
  email: string;
  chat: string;
  time_zone: string;
  contract: CardAgreement['contract'];
  contract_from: string | null;
  contract_to: string | null;
  terms: string;
  /** The working weeks set for them, as a list in JSON. */
  weeks: ColumnType<unknown, string, string>;
  /** The countries set for them, as a list in JSON. */
  countries: ColumnType<unknown, string, string>;
  /** Their days of leave a year, as a decimal text; null: not counted. */
  leave_days: ColumnType<string | null, number | null, number | null>;
}

/** One note a member keeps on a person for themself alone. */
interface PersonNotesTable extends ChangingColumns {
  author: string;
  person: string;
  note: string;
  written_at: string;
}

/** One change of a card, at its place in its history. */
interface PersonCardLogTable extends HistoryColumns {
  person: string;
  /** Each field the change gave a new value, as it was before, as JSON. */
  fields_before: ColumnType<unknown, string, string>;
}

/** What one person chose to be known by in one workspace, by the address they sign in with. */
export interface ProfilesTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  email: string;
  name: string | null;
  picture_choice: ColumnType<'account' | 'none' | 'own', 'account' | 'none' | 'own' | undefined>;
  picture: Buffer | null;
  picture_type: Picture['type'] | null;
  picture_version: string | null;
  account_picture: string | null;
  created_at: Generated<string>;
  updated_at: string | null;
}

/** The tables of the members, what they are known by, the roles, the cards and the notes, by name. */
export interface CardTables {
  workspace_members: WorkspaceMembersTable;
  workspace_roles: WorkspaceRolesTable;
  workspace_role_log: WorkspaceRoleLogTable;
  person_cards: PersonCardsTable;
  person_card_log: PersonCardLogTable;
  person_notes: PersonNotesTable;
  profiles: ProfilesTable;
}
