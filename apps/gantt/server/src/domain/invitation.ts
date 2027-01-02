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
import type { MemberState, WorkspaceMember } from '@vikha/domain';
import { memberFor } from './members.ts';
import { RefusedError } from './recording.ts';
import { inviteMember, inviterFor, seatTold, type Judging } from './seatChanges.ts';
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
  /** A ready role's id, or the name of one of the workspace's own. */
  readonly role: string;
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

/**
 * The member an invitation by the asker, by their email, keeps: invited, with the access given, else the one they have.
 *
 * @throws NotAllowedError when the asker may not invite or give that access (`inviteMember`); RefusedError when the person is in
 * the workspace already, or is given no access and has none.
 * @security the access of whoever is invited - kept from the first moment as it was given, never as the role's template
 * in its place
 */
export function invitedMember(judging: Judging, by: string, { email, given }: Invitee): WorkspaceMember {
  const [{ roster }, asker] = [judging, inviterFor(judging, by)];
  const held = given ?? seatTold(judging, asker, email);
  if (held === null) throw new RefusedError('Nobody at this address was invited yet; invite them with a role');
  const { role, access } = held;
  const person = memberByEmail(roster.team, email);
  const member = inviteMember(judging, by, { email, person, role, access, state: 'invited' });
  if (memberFor(roster, email)?.state === 'active') throw new RefusedError('This person is in the workspace already');
  return member;
}
