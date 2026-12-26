// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An invitation into a workspace: the link that carries it, how long it lives, whom it may name, and why one no longer
 * lets anybody in.
 *
 * @remarks
 * The role is not the invitation's own: it stays with the invited member, so a role or right changed before they join
 * is the one they join with.
 */
import type { AccessRole, MemberState, WorkspaceMember } from '@vikha/domain';
import { changeMember, memberFor, type Roster } from './members.ts';
import { RefusedError } from './recording.ts';
import { memberByEmail } from './team.ts';

/** The page of the copy an invitation opens on. */
export const INVITE_PAGE = '/invite';

/** Where whoever joined arrives: the page asks once how their teammates will see them. */
export const FIRST_VISIT = '/?new=person';

/** How long an invitation lives, in seconds: seven days. */
export const INVITED_FOR = 7 * 24 * 60 * 60;

/**
 * The link of the invitation with this token, in the copy at this origin.
 *
 * @security the invitation's token - it is the link's fragment, which a browser sends to no server, so it stays out of
 * every log and Referer
 */
export function invitationLink(origin: string, token: string): string {
  return `${origin}${INVITE_PAGE}#${token}`;
}

/** Whom the invitation is for, as the person who invites typed it. */
interface Addressee {
  readonly name: string;
  readonly email: string;
}

/** Whom an invitation is asked for, and the access they are given; null for whoever keeps the one they have. */
export interface Invitee extends Addressee {
  readonly given: Pick<WorkspaceMember, 'role' | 'access'> | null;
}

/** An invitation as its link shows it: the workspace, whom it is for, their role as set now, and who sent it. */
export interface Invitation extends Addressee {
  readonly role: AccessRole;
  readonly workspace: { readonly id: string; readonly name: string };
  /** The name of the person who sent it. */
  readonly by: string;
  /** The second it runs out at. */
  readonly expiresAt: number;
}

/**
 * An invitation as kept: also whether somebody joined with it, whether a newer one replaced it, and its member's state.
 */
export interface KeptInvitation extends Invitation {
  readonly isUsed: boolean;
  readonly isWithdrawn: boolean;
  readonly state: MemberState;
}

/** An open invitation as the person it is for finds it on their list: the workspace, its icon, who sent it. */
export interface WaitingInvitation {
  readonly workspace: { readonly id: string; readonly name: string };
  /** The workspace's icon; null when it has none. */
  readonly logo: string | null;
  /** The name of the person who sent it. */
  readonly by: string;
  /** The address it is for. */
  readonly email: string;
}

/** Why an invitation lets nobody in, or not this person (`otherAddress`). */
export type InvitationRefusal = 'unknown' | 'used' | 'withdrawn' | 'expired' | 'otherAddress';

/** What the person is told, by why. */
const TOLD: Readonly<Record<InvitationRefusal, string>> = {
  unknown: 'This invitation link is not one of this copy; ask for a new one',
  used: 'This invitation was used already; sign in as usual, or ask for a new one',
  withdrawn: 'This invitation is no longer open; ask for a new one',
  expired: 'This invitation ran out; ask for a new one',
  otherAddress: 'This invitation is for another address; sign in with the one it was sent to',
};

/** An invitation that does not let the person in; the message is for them. */
export class InvitationRefused extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'InvitationRefused';
  readonly why: InvitationRefusal;

  /** Refused for this reason. */
  constructor(why: InvitationRefusal) {
    super(TOLD[why]);
    this.why = why;
  }
}

/** Why the invitation lets nobody in at this second; null while it is open. */
function closedBy(kept: KeptInvitation, now: number): InvitationRefusal | null {
  if (kept.isUsed) return 'used';
  if (kept.isWithdrawn || kept.state !== 'invited') return 'withdrawn';
  return kept.expiresAt <= now ? 'expired' : null;
}

/**
 * The invitation, open at this second.
 *
 * @throws InvitationRefused when there is none, or it lets nobody in any more.
 */
export function openInvitation(kept: KeptInvitation | null, now: number): Invitation {
  if (kept === null) throw new InvitationRefused('unknown');
  const why = closedBy(kept, now);
  if (why !== null) throw new InvitationRefused(why);
  return kept;
}

/** The refusal to invite somebody who is in the workspace. */
export function alreadyIn(): RefusedError {
  return new RefusedError('This person is in the workspace already');
}

/**
 * The member an invitation by the asker, by their email, keeps: invited, with the access given, else the one they have.
 *
 * @throws NotAllowedError when the asker may not give that access (`changeMember`); RefusedError when the person is in
 * the workspace already, or is given no access and has none.
 * @security the access of whoever is invited - kept from the first moment as it was given, never as the role's template
 * in its place
 */
export function invitedMember(roster: Roster, by: string, { email, given }: Invitee): WorkspaceMember {
  const [before, person] = [memberFor(roster, email), memberByEmail(roster.team, email)];
  const held = given ?? before;
  if (held === null) throw new RefusedError('Nobody at this address was invited yet; invite them with a role');
  const { role, access } = held;
  const member = changeMember(roster, by, { email, person, role, access, state: 'invited' });
  if (before?.state === 'active') throw alreadyIn();
  return member;
}
