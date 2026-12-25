// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What keeping the copy's workspace needs from outside: the database's workspaces and the files beside them; `ports.ts` hands them on. */
import type { AccessRole, GanttCost, GanttReceipt, ProblemRule, WorkspaceMember } from '@vikha/domain';
import type { Newcomer } from '../domain/demo.ts';
import type { CardSent } from '../domain/keepingCards.ts';
import type { TimeOffSent } from '../domain/keepingTimeOff.ts';
import type { Picture } from '../domain/profile.ts';
import type { RawPayment, RawPaymentsDoc } from '../domain/raw.ts';
import type { TeamToml } from '../domain/team.ts';
import type { Workspace, WorkspaceDraft } from '../domain/workspace.ts';

/** The copy's workspaces: none in a new copy and in one whose workspaces were deleted, else one or more. */
export interface Workspaces {
  /** The copy's first workspace, never one kept beside it; null when it was deleted or the copy never had one. */
  first(): Promise<Workspace | null>;
  /** The workspace with this id; null when there is none. */
  byId(id: string): Promise<Workspace | null>;
  /** Whether the copy has ever held a workspace, the deleted ones included. */
  hadOne(): Promise<boolean>;
  /** Whether the copy holds any workspace now. */
  holdsAny(): Promise<boolean>;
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
  /** Keep this team in the workspace, in place of the one it holds. */
  keepTeam(id: string, team: TeamToml): Promise<void>;
  /** Keep the day a demo workspace was last caught up to, `YYYY-MM-DD`. */
  keepCaughtUp(id: string, day: string): Promise<void>;
  /** Keep this email, lower case, as the workspace's owner when it has none: false when it has one already. */
  keepOwner(id: string, email: string): Promise<boolean>;
  /** Delete the workspace with this id and every row of its data for good, at once; the copy's mark stays. */
  wipe(id: string): Promise<void>;
  /**
   * Keep the workspace's name, settings and tokens as they are in it, and the entry in its history, the example's rows
   * it names deleted for good, in one transaction.
   */
  keepChange(workspace: Workspace, entry: WorkspaceEntry): Promise<void>;
}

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

/** A workspace as the copy holds it now: its id, its name and its own part of its address. */
export interface Addressed extends Entered {
  readonly address: string;
}

/** Which workspace an address leads to. */
export interface WorkspaceAddresses {
  /** The id of the workspace with this address, else of the one that had it before; null when none has or had it. */
  idAt(address: string): Promise<string | null>;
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
  readonly role: AccessRole;
}

/** A workspace as a person's list shows it: also how many people are in it, and the day they last came into it. */
export interface ListedWorkspace extends Membership {
  readonly members: number;
  /** The day, `YYYY-MM-DD` in the workspace's time zone; null while they never came in since it is kept. */
  readonly lastIn: string | null;
}

/** The day each person last came into each workspace, by their email in lower case. */
export interface Visits {
  /** The day the person last came into this workspace; null when none is kept. */
  lastOf(workspace: string, email: string): Promise<string | null>;
  /** Keep that the person came into this workspace on this day. */
  keep(workspace: string, email: string, day: string): Promise<void>;
}

/** The copy's workspaces as the switcher meets them: who is in which, and a new one made. */
export interface SwitcherWorkspaces {
  /** The workspace with this id and the person's role in it, when they are an active member; null when not, or none. */
  memberIn(id: string, email: string): Promise<Membership | null>;
  /** The workspace with this id as the person's list shows it; null as in `memberIn`. */
  listedFor(id: string, email: string): Promise<ListedWorkspace | null>;
  /** Keep that the person came into this workspace today; nothing when there is none. */
  cameIn(id: string, email: string): Promise<void>;
  /** The ids of every workspace the person belongs to: the ones they own first, each group the oldest first. */
  allOf(email: string): Promise<readonly string[]>;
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
  readonly payments: RawPaymentsDoc & { readonly payments: RawPayment[] };
  /** The money received on the demo's payments. */
  readonly receipts: readonly DemoReceipt[];
  /** What the studio booked to pay for. */
  readonly costs: readonly DemoCost[];
}

/** Time off one of the studio's people asks for, and what the PM decides on it (null: it waits). */
export interface DemoRequest {
  readonly off: TimeOffSent;
  readonly decided: 'approved' | 'declined' | null;
}

/** What the card of one of the studio's people says. */
export interface DemoCard {
  readonly person: string;
  readonly card: CardSent;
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
  /** The time off its people ask for on the day the demo is made. */
  requests(day: string): readonly DemoRequest[];
  /** The cards its people have on that day. */
  cards(day: string): readonly DemoCard[];
  /** The rule of the check the studio switched off, and of the problem it said is not one. */
  readonly decided: { readonly off: ProblemRule; readonly dismissed: ProblemRule };
  /** The photos its people put in, each by their email. */
  readonly photos: readonly { readonly email: string; readonly picture: Picture }[];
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
