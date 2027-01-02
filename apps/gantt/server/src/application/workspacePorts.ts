// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What keeping the copy's workspace needs from outside: the database's workspaces and the files beside them; `ports.ts` hands them on. */
import type { Role, WorkspaceMember } from '@vikha/domain';
import type { RoleWord } from '../domain/rolesTold.ts';
import type { Newcomer } from '../domain/newcomers.ts';
import type { OwnedWorkspace } from '../domain/ownerAddresses.ts';
import type { Workspace, WorkspaceDraft } from '../domain/workspace.ts';
import type { RolesStore } from './rolePorts.ts';

/** The copy's workspaces: none in a new copy and in one whose workspaces were deleted, else one or more. */
export interface Workspaces {
  /** The copy's first workspace, never one kept beside it; null when it was deleted or the copy never had one. */
  first(): Promise<Workspace | null>;
  /** The workspace with this id; null when there is none. */
  byId(id: string): Promise<Workspace | null>;
  /** The same, with which of its keepings it is. */
  asKept(id: string): Promise<KeptWorkspace | null>;
  /** Which of its keepings the workspace with this id is at now; null when there is none. */
  keepingOf(id: string): Promise<string | null>;
  /** Whether the copy has ever held a workspace, the deleted ones included. */
  hadOne(): Promise<boolean>;
  /** Whether the copy holds any workspace now. */
  holdsAny(): Promise<boolean>;
  /** Whether the copy holds no workspace but this one. */
  isOnly(id: string): Promise<boolean>;
  /** Whether no workspace of the copy has this address. */
  isAddressFree(address: string): Promise<boolean>;
  /**
   * Keep the draft as the copy's first workspace, at this address (none: one made from its name), and mark the copy as
   * having had one; null when it holds any workspace already.
   */
  keepFirst(draft: WorkspaceDraft, address?: string | null): Promise<Workspace | null>;
  /**
   * Keep the draft as another workspace beside the copy's, which has had one already, at this address (null: one made
   * from its name): the workspace kept.
   *
   * @throws AddressTakenError when another workspace has the address.
   */
  keepBeside(draft: WorkspaceDraft, address: string | null): Promise<Workspace>;
  /** What the workspace with this id is called and whose it is, with nothing else of it read; null when there is none. */
  owned(id: string): Promise<OwnedWorkspace | null>;
  /** Keep this email, lower case, as the workspace's owner when it has none: false when it has one already. */
  keepOwner(id: string, email: string): Promise<boolean>;
  /** Delete the workspace with this id and every row of its data for good, at once; the copy's mark stays. */
  wipe(id: string): Promise<void>;
  /**
   * Keep what the change makes of the workspace with this id as it is kept at that moment, whichever server kept it
   * last, with its line in the history, the example's rows that line names deleted for good: all of it or nothing.
   *
   * @remarks
   * Of two changes at once the second is made of what the first left. Nothing is written when the change makes null.
   *
   * @throws RefusedError when the workspace is kept no more; AddressTakenError when another has the address; what the
   * change throws.
   */
  change(id: string, changing: WorkspaceChanging): Promise<WorkspaceAfter>;
}

/** A workspace as its store keeps it, and which of its keepings that is: every write of it, by any server, makes another. */
export interface KeptWorkspace {
  readonly workspace: Workspace;
  /** Told apart from another, and nothing else: neither shown nor put in an order. */
  readonly keeping: string;
}

/** A workspace after a change, and the keeping the change was made of: its own when nothing was written. */
export interface WorkspaceAfter extends KeptWorkspace {
  readonly over: string;
}

/** What a change makes of the workspace as kept: the one kept next with its line in the history (null: none); null: nothing. */
export type WorkspaceChanging = (
  kept: Workspace,
) => { readonly workspace: Workspace; readonly entry: WorkspaceEntry | null } | null;

/** A change to the workspace's settings as its history keeps it: who made it (their email), why, and what it changed. */
export interface WorkspaceEntry {
  readonly by: string;
  readonly comment: string;
  readonly summary: string;
  /** The rows that leave with the change, when it deletes the example (`example.ts`); not kept in the history. */
  readonly gone?: ExampleRows;
}

/** Who recorded something, and the pattern of the reason they gave. */
interface RecordedBy {
  readonly by: string;
  readonly reason: string;
}

/** What tells the records of the example a workspace started from: only these are deleted with it. */
export interface ExampleRows {
  /** Its payments' ids. */
  readonly payments: readonly string[];
  /** Its members' emails, lower case; what they chose to be known by goes with them. */
  readonly members: readonly string[];
  /**
   * Its procurements and what it decided about its problems: who recorded each, and the pattern of the reason they gave;
   * its time off and its people's cards by the reason alone, since each person asked for their own time off.
   */
  readonly recorded: RecordedBy;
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
  /** The ids of every workspace the person belongs to: the ones they own first, each group the oldest first. */
  allOf(email: string): Promise<string[]>;
  /** Whether this workspace is one of those, with no other looked at. */
  isIn(id: string, email: string): Promise<boolean>;
}

/** A workspace as a browser remembers entering it: its id and its name then. */
export interface Entered {
  readonly id: string;
  readonly name: string;
}

/** A workspace as the copy holds it now: its id, its name and its own part of its address. */
export interface Addressed extends Entered {
  readonly address: string;
}

/** Which workspace an address leads to, and the copy's own where a browser opened none. */
export interface WorkspaceAddresses {
  /** The id of the workspace with this address, else of the one that had it before; null when none has or had it. */
  idAt(address: string): Promise<string | null>;
  /** The id of the workspace anybody came into last, else of the oldest; null when the copy holds none. */
  enteredLast(): Promise<string | null>;
}

/** The name and the address a workspace is asked for with; a null address is made from the name. */
export interface AskedName {
  readonly name: string;
  readonly address: string | null;
}

/** What a person asks a new workspace to be: its name, its address, and whether it starts from the example or empty. */
export interface AskedWorkspace extends AskedName {
  readonly start: 'example' | 'empty';
}

/** A workspace a person is in, as the switcher shows it: its id, name, address and icon now and their role there. */
export interface Membership extends Addressed {
  /** The icon as a picture's `data:` address; null when it has none. */
  readonly logo: string | null;
  readonly role: RoleWord;
}

/** A workspace as a person's list shows it: also how many people are in it, and the day they last came into it. */
export interface ListedWorkspace extends Membership {
  readonly members: number;
  /** The day, `YYYY-MM-DD` in the workspace's time zone; null while they never came in since it is kept. */
  readonly lastIn: string | null;
}

/** The day each person last came into each workspace, by their email in lower case. */
export interface Visits {
  /** Keep that the person came into this workspace on this day. */
  keep(workspace: string, email: string, day: string): Promise<void>;
}

/** The copy's workspaces as the switcher meets them: who is in which, and a new one made. */
export interface SwitcherWorkspaces {
  /** The workspace with this id and the person's role in it, when they are an active member; null when not, or none. */
  memberIn(id: string, email: string): Promise<Membership | null>;
  /** These workspaces as the person's list shows them, in this order; one `memberIn` answers null for is left out. */
  listedFor(ids: readonly string[], email: string): Promise<ListedWorkspace[]>;
  /** Keep that the person came into this workspace today; nothing when there is none. */
  cameIn(id: string, email: string): Promise<void>;
  /** The ids of every workspace the person belongs to: the ones they own first, each group the oldest first. */
  allOf(email: string): Promise<readonly string[]>;
  /** Whether the copy holds no workspace but this one. */
  isOnly(id: string): Promise<boolean>;
  /** Whether a new workspace may have this address: it may be one, is not kept for Vikha, and no workspace has it. */
  isFree(address: string): Promise<boolean>;
  /**
   * A new workspace as asked, owned by its maker: the copy's first while it holds none, else beside its others.
   *
   * @throws RefusedError when the name or the address is not one; AddressTakenError when the address is another
   * workspace's or kept for Vikha.
   */
  make(maker: Newcomer, asked: AskedWorkspace): Promise<Addressed>;
  /** The same, only while the copy holds no workspace; null, and nothing made, when it holds any. */
  makeFirst(maker: Newcomer, asked: AskedWorkspace): Promise<Addressed | null>;
}

/** The seats of a workspace as kept at the moment one of them is judged. */
export interface SeatsKept {
  readonly members: readonly WorkspaceMember[];
  /** The roles the workspace keeps then. */
  readonly roles: readonly Role[];
  /** Whether the person of the seat judged ever came in; false for an address with no seat. */
  readonly hasComeIn: boolean;
}

/** A change of one seat: whose, by their address in lower case, who makes it (their email) and why. */
export interface SeatChange {
  readonly email: string;
  readonly by: string;
  readonly note: string;
  /** The member as they will be kept, judged on the seats as they stand then; what it throws keeps nothing. */
  readonly judge: (kept: SeatsKept) => WorkspaceMember;
}

/** The people of a workspace whose role or rights were set, who were invited or who left, never its owner; and its roles. */
export interface MembersStore {
  /** The roles the workspaces keep, beside the members who have them. */
  readonly roles: RolesStore;
  /** The workspace's kept members, by email. */
  kept(workspace: string): Promise<WorkspaceMember[]>;
  /**
   * Keep the seat as the change judges it, in place of the one kept with the address: the member kept.
   *
   * @remarks
   * Of two changes of one seat at once the second is judged on what the first left.
   *
   * @throws what the change's judgement throws, with nothing kept.
   */
  change(workspace: string, change: SeatChange): Promise<WorkspaceMember>;
}
