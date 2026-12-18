// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What keeping the copy's workspace needs from outside: the database's workspaces and the files beside them; `ports.ts` hands them on. */
import type { WorkspaceMember } from '@vikha/domain';
import type { RawPaymentsDoc } from '../domain/raw.ts';
import type { TeamToml } from '../domain/team.ts';
import type { Workspace, WorkspaceDraft } from '../domain/workspace.ts';

/** The copy's workspaces: one today, or none in a new copy and in one whose workspace was deleted. */
export interface Workspaces {
  /** The first workspace; null when the copy holds none. */
  first(): Promise<Workspace | null>;
  /** Whether the copy has ever held a workspace, the deleted ones included. */
  hadOne(): Promise<boolean>;
  /** Keep the draft as the copy's first workspace and mark the copy as having had one; null when it holds one already. */
  keepFirst(draft: WorkspaceDraft): Promise<Workspace | null>;
  /** Keep this team in the workspace, in place of the one it holds. */
  keepTeam(id: string, team: TeamToml): Promise<void>;
  /** Keep this email, lower case, as the workspace's owner when it has none: false when it has one already. */
  keepOwner(id: string, email: string): Promise<boolean>;
  /** Delete the workspace and every row of its data for good, in one transaction; the copy's mark stays. */
  wipe(): Promise<void>;
}

/** The files a workspace keeps outside the database: the invented seed a demo is filled from, and its task copy. */
export interface WorkspaceFiles {
  /** The seed's team. */
  seedTeam(): Promise<TeamToml>;
  /** The seed's payments file, validated. */
  seedPayments(): Promise<RawPaymentsDoc>;
  /** Put the seed's tasks into the workspace's task copy, as a last pull would have left them. */
  seedTasks(): Promise<void>;
  /** Remove the workspace's task copy. */
  dropTasks(): Promise<void>;
}

/** A member's role, rights or state as set, with who set them (their email) and why. */
export interface MemberChange {
  readonly member: WorkspaceMember;
  readonly by: string;
  readonly note: string;
}

/** The people of a workspace whose role or rights were set, who were invited or who left; never its owner. */
export interface MembersStore {
  /** The workspace's kept members, by email. */
  kept(workspace: string): Promise<WorkspaceMember[]>;
  /** Keep the member in the workspace, in place of the one kept with their email, saying who and why. */
  keep(workspace: string, change: MemberChange): Promise<void>;
}
