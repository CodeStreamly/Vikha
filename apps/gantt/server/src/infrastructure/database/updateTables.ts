// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of the copy's updates and sign-in, and of the projects a workspace knows and the invitations into it, as
 * the migrations make them, typed for Kysely; and the columns the tables of a workspace share.
 *
 * @remarks
 * The copy's own, no workspace's: the last update started at night, the switch of the night updates and the update
 * channel chosen; its sign-in client, the accounts that signed in and their sessions. A workspace's: its projects and their history,
 * and the tasks pulled from its tracker. `schema.ts` joins them into the database.
 */
import type { SignInAudience, TrialFailureKind } from '@vikha/domain';
import type { ColumnType, Generated } from 'kysely';

/** A column the database fills unless given. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;

/** The columns of a row a workspace owns: its id, whose it is and when it was made. */
export interface OwnedColumns {
  id: Generated<string>;
  /** The workspace the row belongs to. */
  workspace_id: string;
  created_at: Generated<string>;
}

/** The columns of a row a workspace owns that changes in place: when it last did, null while it never has. */
export interface ChangingColumns extends OwnedColumns {
  updated_at: string | null;
}

/** The columns of a log's line: who changed what the log is of, when, what and why. */
export interface LogColumns extends Pick<OwnedColumns, 'id' | 'workspace_id'> {
  at: string;
  by_person: string;
  /** The agent that made the change for that person; null when the person did. */
  agent: string | null;
  action: string;
  summary: string;
  comment: string;
}

/** The columns of a line at its place in the history of one thing. */
export interface HistoryColumns extends LogColumns, OwnedColumns {
  position: number;
}

/** The last update the copy started by itself at night, one row. */
interface NightUpdatesTable {
  id: number;
  version: string;
  started_at: string;
  updated_at: Defaulted<string>;
}

/** The switch of the copy's night updates: as last turned and by whom, one row. */
interface NightSwitchesTable {
  id: number;
  is_on: boolean;
  /** Null for a switch carried over from the settings, which never said who turned it. */
  chosen_by: string | null;
  created_at: Defaulted<string>;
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
  night_switches: NightSwitchesTable;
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
  set_at: Defaulted<string>;
  /** Who passed its trial, as their account names them, and when: all three or none. */
  tested_name: string | null;
  tested_email: string | null;
  tested_at: string | null;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string>;
}

/** The copy's sign-in client on trial, one row. */
interface SignInTrialsTable {
  id: number;
  /** This save's own id. */
  attempt: Defaulted<string>;
  client_id: string;
  /** The secret, sealed with the copy's key. */
  sealed_secret: string;
  audience: SignInAudience;
  set_by: string;
  set_at: Defaulted<string>;
  /** How its last trial failed; null when none did. */
  failure: TrialFailureKind | null;
  reason: Defaulted<string>;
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
  sign_in_trials: SignInTrialsTable;
  sign_in_accounts: SignInAccountsTable;
  sign_in_sessions: SignInSessionsTable;
}

/** One link sent to one address into one workspace. */
interface WorkspaceInvitationsTable extends ChangingColumns {
  /** The SHA-256 of the link's token, in hex. */
  token_hash: string;
  email: string;
  name: string;
  invited_by: string;
  invited_by_name: string;
  expires_at: string;
  used_at: string | null;
  withdrawn_at: string | null;
}

/** One address a workspace had before the one it has now, leading to it until a workspace takes that address. */
interface WorkspaceFormerAddressesTable extends OwnedColumns {
  address: string;
}

/** The day one person last came into one workspace. */
interface WorkspaceVisitsTable {
  workspace_id: string;
  email: string;
  last_on: string;
  created_at: Generated<string>;
  updated_at: string | null;
}

/** The tables of the invitations, of who came in when and of the addresses workspaces left. */
export interface InvitationTables {
  workspace_invitations: WorkspaceInvitationsTable;
  workspace_visits: WorkspaceVisitsTable;
  workspace_former_addresses: WorkspaceFormerAddressesTable;
}

/** A jsonb column: any value read (validated by its reader), JSON text written. */
type Json = ColumnType<unknown, string, string>;

/** A jsonb column that may hold nothing. */
type JsonOrNull = ColumnType<unknown, string | null, string | null>;

/** One project of a workspace: its id on the chart, its name, its sources, the names it had and an own one's days. */
interface ProjectsTable extends ChangingColumns {
  project: string;
  name: string;
  sources: Json;
  former_names: Json;
  code: string | null;
  is_own: Defaulted<boolean>;
  first_day: string | null;
  deadline: string | null;
}

/** One change of what a project is called, at its place in the project's history. */
interface ProjectLogTable extends HistoryColumns {
  project: string;
  naming_before: JsonOrNull;
}

/** The projects' tables by name. */
export interface ProjectTables {
  project_log: ProjectLogTable;
  projects: ProjectsTable;
}

/** The last pull of a workspace's tasks. */
interface TrackerPullsTable extends ChangingColumns {
  /** The number of the last pull that changed the tasks; 0 while none did. */
  pull: Defaulted<number>;
  /** What that pull left beside the tasks, in JSON; null while none did. */
  state: string | null;
  /** When the last pull that was done was, changed the tasks or not; empty before it. */
  as_of: Defaulted<string>;
  is_part: Defaulted<boolean>;
  /** Why the pulls since failed; null when none did. */
  failure: string | null;
}

/** A task as the tracker sent it. */
interface TrackerTasksTable extends ChangingColumns {
  task_key: string;
  /** The number of the pull that brought it. */
  pull: number;
  /** Its JSON, packed by gzip. */
  body: Buffer;
}

/** What the page that ranks a workspace's projects said when it was last read. */
interface ProjectRankingsTable extends ChangingColumns {
  /** The page's address. */
  page: string;
  /** Project name to priority, as JSON with its keys in order. */
  ranking: string;
  /** The moment the page was read. */
  read_moment: string;
}

/** What is kept of the workspaces' trackers. */
export interface TrackerTables {
  project_rankings: ProjectRankingsTable;
  tracker_pulls: TrackerPullsTable;
  tracker_tasks: TrackerTasksTable;
}
