// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What keeping the copy's workspace needs from outside: the database's workspaces and the files beside them; `ports.ts` hands them on. */
import type { AccessRole, GanttCost, GanttReceipt, WorkspaceMember } from '@vikha/domain';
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

/** The files a workspace keeps outside the database: its task copy. */
export interface WorkspaceFiles {
  /** Remove the workspace's task copy. */
  dropTasks(): Promise<void>;
}

/** A procurement of the demo, its project named by name (the plan gives its id). */
export type DemoCost = Omit<GanttCost, 'id' | 'log'>;

/** Money received on one of the demo's payments, by the payment's id. */
export type DemoReceipt = GanttReceipt & { readonly payment: string };

/** A member of the demo besides its owner: their email, id on the team, role and the projects they see by name. */
export interface DemoMember {
  readonly email: string;
  readonly person: string;
  readonly role: AccessRole;
  /** The projects they see by name; null: every one. */
  readonly projects: readonly string[] | null;
}

/** The invented studio a demo is filled with, dated from the day it is made (`YYYY-MM-DD`). */
export interface DemoContent {
  /** The id of the PM's seat: the newcomer takes it, and the demo's changes are theirs. */
  readonly seat: string;
  /** The team. */
  team(made: string): TeamToml;
  /** The clients' payments, as the PM's payments file holds them. */
  payments(made: string): RawPaymentsDoc;
  /** What the studio pays for. */
  costs(made: string): DemoCost[];
  /** Money received on its payments besides what their invoices say was paid. */
  receipts(made: string): DemoReceipt[];
  /** Who sees what besides the owner. */
  members(): readonly DemoMember[];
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
