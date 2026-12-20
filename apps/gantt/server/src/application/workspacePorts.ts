// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What keeping the copy's workspace needs from outside: the database's workspaces and the files beside them; `ports.ts` hands them on. */
import type { AccessRole, GanttCost, GanttReceipt, WorkspaceMember } from '@vikha/domain';
import type { RawPaymentsDoc } from '../domain/raw.ts';
import type { TeamToml } from '../domain/team.ts';
import type { Workspace, WorkspaceDraft } from '../domain/workspace.ts';

/** The copy's workspaces: none in a new copy and in one whose workspaces were deleted, else one or more. */
export interface Workspaces {
  /** The first workspace; null when the copy holds none. */
  first(): Promise<Workspace | null>;
  /** The workspace with this id; null when there is none. */
  byId(id: string): Promise<Workspace | null>;
  /** Whether the copy has ever held a workspace, the deleted ones included. */
  hadOne(): Promise<boolean>;
  /** Keep the draft as the copy's first workspace and mark the copy as having had one; null when it holds one already. */
  keepFirst(draft: WorkspaceDraft): Promise<Workspace | null>;
  /** Keep the draft as another workspace beside the copy's, which has had one already: the workspace kept. */
  keepBeside(draft: WorkspaceDraft): Promise<Workspace>;
  /** Keep this team in the workspace, in place of the one it holds. */
  keepTeam(id: string, team: TeamToml): Promise<void>;
  /** Keep the day a demo workspace was last caught up to, `YYYY-MM-DD`. */
  keepCaughtUp(id: string, day: string): Promise<void>;
  /** Keep this email, lower case, as the workspace's owner when it has none: false when it has one already. */
  keepOwner(id: string, email: string): Promise<boolean>;
  /** Delete the workspace with this id and every row of its data for good, at once; the copy's mark stays. */
  wipe(id: string): Promise<void>;
  /** Keep the workspace's name, settings and tokens as they are in it, and the entry in its history, in one transaction. */
  keepChange(workspace: Workspace, entry: WorkspaceEntry): Promise<void>;
}

/** A change to the workspace's settings as its history keeps it: who made it (their email), why, and what it changed. */
export interface WorkspaceEntry {
  readonly by: string;
  readonly comment: string;
  readonly summary: string;
}

/** The files the workspaces keep outside the database: each one's task copy. */
export interface WorkspaceFiles {
  /** Remove the task copy of the workspace with this id. */
  dropTasks(id: string): Promise<void>;
}

/**
 * The workspaces each person belongs to, by email, as the rights guard lets them in: the ones they own, the ones where
 * their member's row is active, and the ones whose team names them with no row that says otherwise.
 *
 * @remarks
 * The owner is named in the workspace's settings, never a row (`MembersStore`).
 */
export interface Belonging {
  /** The id of the person's own first workspace: the first they own, else the first they belong to; null for none. */
  firstOf(email: string): Promise<string | null>;
  /** The ids of every workspace the person belongs to: the ones they own first, each group the oldest first. */
  allOf(email: string): Promise<string[]>;
}

/** A workspace as a browser remembers entering it: its id and its name then. */
export interface Entered {
  readonly id: string;
  readonly name: string;
}

/** A workspace a person is in, as the switcher shows it: its id, its name now and their role there. */
export interface Membership extends Entered {
  readonly role: AccessRole;
}

/** The copy's workspaces as the switcher meets them: who is in which, and a new one made. */
export interface SwitcherWorkspaces {
  /** The workspace with this id and the person's role in it, when they are an active member; null when not, or none. */
  memberIn(id: string, email: string): Promise<Membership | null>;
  /** The ids of every workspace the person belongs to: the ones they own first, each group the oldest first. */
  allOf(email: string): Promise<readonly string[]>;
  /**
   * A new empty workspace with this name, owned by this email, beside the copy's others.
   *
   * @throws RefusedError when the name is not one, or the copy holds no workspace yet.
   */
  make(owner: string, name: string): Promise<Entered>;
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

/** The days a demo is caught up over: after the day it was last caught up to (null: a demo being made), up to today. */
export interface DemoSpan {
  readonly after: string | null;
  readonly upTo: string;
}

/** What a span of days adds to a demo's books, each part through its use case. */
export interface DemoEvents {
  /** The payments that became known, as the PM's payments file holds them. */
  readonly payments: RawPaymentsDoc;
  /** The money received on the demo's payments. */
  readonly receipts: readonly DemoReceipt[];
  /** What the studio booked to pay for. */
  readonly costs: readonly DemoCost[];
}

/** The invented studio a demo is filled with: one timeline, of which a day (`YYYY-MM-DD`) shows up to six months ahead. */
export interface DemoContent {
  /** The id of the PM's seat: the newcomer takes it, and the demo's changes are theirs. */
  readonly seat: string;
  /** The team, with the time off known on the day. */
  team(day: string): TeamToml;
  /** What the span of days adds to the demo's books. */
  events(span: DemoSpan): DemoEvents;
  /** Who sees what besides the owner, the projects named as known on the day. */
  members(day: string): readonly DemoMember[];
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
