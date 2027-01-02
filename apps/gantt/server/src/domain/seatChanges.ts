// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who may change somebody's access or invite them, and what a change makes of their seat (`members.ts` says who they
 * are).
 */
import {
  assigns,
  memberBack,
  canonical,
  passes,
  roleBy,
  type AccessFinding,
  type MemberState,
  type RoleSpace,
  type WorkspaceMember,
} from '@vikha/domain';
import { memberFor, NotAllowedError, type Roster } from './members.ts';
import { knownAs } from './ownerAddresses.ts';
import { isMet, OF_PEOPLE } from './needs.ts';
import { Rights } from './rights.ts';
import { isSeatTold } from './seatsSeen.ts';
import { byHandKept } from './setByHand.ts';
import { memberByEmail } from './team.ts';

/** What a change of a member is judged on: everyone in the workspace, and the space their rights are read from. */
export interface Judging {
  readonly roster: Roster;
  readonly space: RoleSpace;
  /** Whether the person of the seat had come in before they left; false for a seat nobody kept. */
  readonly hasComeIn: boolean;
}

/** What a change gives or takes that is not its maker's to give, in a word or two. */
function findingTold(finding: Exclude<AccessFinding, { readonly role: string }>): string {
  if ('kind' in finding) return `${finding.kind}, ${finding.act}`;
  if ('project' in finding) return finding.project === '*' ? 'every project' : `the project ${finding.project}`;
  return `${finding.except}, set by hand`;
}

/**
 * The asker, by their email, who does this with the people of the workspace.
 *
 * @throws NotAllowedError when they are not in it now, or may not.
 */
function askerFor(
  { roster, space }: Judging,
  by: string,
  need: typeof OF_PEOPLE.roles | typeof OF_PEOPLE.added,
): WorkspaceMember {
  const asker = memberFor(roster, by);
  if (asker === null || !isMet(new Rights(space, asker), need)) {
    throw new NotAllowedError('Only someone who may edit the team changes a person’s access');
  }
  return asker;
}

/**
 * The asker, by their email, who brings people in and gives them access.
 *
 * @remarks
 * Asked before whose address it is, so whoever may not do both is refused in the same words over every address.
 *
 * @throws NotAllowedError when they are not in the workspace now, or may not do both.
 */
export function inviterFor(judging: Judging, by: string): WorkspaceMember {
  askerFor(judging, by, OF_PEOPLE.added);
  return askerFor(judging, by, OF_PEOPLE.roles);
}

/**
 * The member as they will be kept, on the place their address has on the team.
 *
 * @throws NotAllowedError when someone would be made the owner, or the owner's access would change.
 */
function memberKept(roster: Roster, member: WorkspaceMember): WorkspaceMember {
  if (member.role === 'owner') throw new NotAllowedError('The workspace has one owner; nobody is made the owner here');
  const email = member.email.toLowerCase();
  if (knownAs(roster, email) === roster.owner) {
    throw new NotAllowedError('The owner’s access is all of it and is not changed');
  }
  return { ...member, email, person: memberByEmail(roster.team, email) };
}

/** A seat before a change, null for none, and after it. */
interface SeatMove {
  readonly was: WorkspaceMember | null;
  readonly now: WorkspaceMember;
}

/** What the move gives or takes that is not the asker's to give; first a role the workspace does not have, on no project too. */
function beyond(space: RoleSpace, asker: WorkspaceMember, { was, now }: SeatMove): AccessFinding[] {
  const isUnknown = now.role !== was?.role && roleBy(space.roles, now.role) === null;
  return isUnknown ? [{ role: now.role }] : passes(space, asker, { was, now });
}

/**
 * Refuses a change that gives or takes what is not the asker's to give; the owner gives anything the workspace has.
 *
 * @throws NotAllowedError when the asker, who may change roles, changes their own access, by another address of theirs
 * too, when the workspace has no such role, or with the first thing the change gives or takes that they do not have.
 */
function refuseBeyond({ space }: Judging, asker: WorkspaceMember, { was, now }: SeatMove): void {
  if (!assigns(space, asker, now)) throw new NotAllowedError('Nobody changes their own access; the owner does');
  const [found] = beyond(space, asker, { was, now });
  if (found === undefined) return;
  if ('role' in found) throw new NotAllowedError(`This workspace has no role to give called ${found.role}`);
  const isGiven = passes(space, asker, { was: null, now }).length > 0;
  const why = isGiven
    ? 'Nobody grants more than they hold themselves'
    : 'Nobody changes someone who holds more than they do';
  throw new NotAllowedError(`${why}: ${findingTold(found)}`);
}

/** Refuses what the workspace does not keep yet: a role that reaches the people of one's teams, an exception newly given. */
function refuseUnkept(was: WorkspaceMember | null, { role, access }: WorkspaceMember): void {
  if (role === 'resources' && was?.role !== role) {
    throw new NotAllowedError('This workspace keeps no teams yet, so nobody is given the role over the people of one');
  }
  const had = new Set(was?.access.except?.map(canonical));
  if (access.except?.some((one) => !had.has(canonical(one))) === true) {
    throw new NotAllowedError('Vikha does not keep an exception by the kind of data yet');
  }
}

/** The member given their access back: with nothing of what was set by hand when their role is gone, till one is given. */
function backIn(space: RoleSpace, was: WorkspaceMember | null, now: WorkspaceMember): WorkspaceMember {
  const isBack = was?.state === 'left' && now.state !== 'left';
  const back = isBack ? memberBack(space, now) : now;
  return 'roleGone' in back ? { ...now, access: {} } : now;
}

/** The access sent with what was set by hand over the role before, once it is what the workspace keeps. */
function accessKept({ space }: Judging, was: WorkspaceMember | null, sent: WorkspaceMember): WorkspaceMember {
  refuseUnkept(was, sent);
  return byHandKept(space.roles, was, sent);
}

/**
 * Whether the person is in once this is saved: a save takes a seat away and gives it back, and nothing else.
 *
 * @remarks
 * Somebody invited comes in by their own acceptance, and one who left is in at once only when they had come in before.
 */
function stateKept(was: WorkspaceMember | null, sent: MemberState, hasComeIn: boolean): MemberState {
  if (was === null) return 'invited';
  if (sent === 'left' || was.state !== 'left') return sent === 'left' ? 'left' : was.state;
  return sent === 'active' && hasComeIn ? 'active' : 'invited';
}

/**
 * The member as they will be kept, once the asker, by their email, may make the change; at an address nobody kept they
 * are invited, by one who may bring people in.
 *
 * @throws NotAllowedError when the asker may not change roles or bring a new person in, when someone would be made the
 * owner, when the owner's access would change, or when the change reaches past the asker's own rights (`refuseBeyond`).
 * @security every change of a member - judged by what it gives and takes, whoever sends it and however
 */
export function changeMember(judging: Judging, by: string, member: WorkspaceMember): WorkspaceMember {
  const asker = askerFor(judging, by, OF_PEOPLE.roles);
  const { roster, space, hasComeIn } = judging;
  const sent = memberKept(roster, member);
  const was = memberFor(roster, sent.email);
  if (was === null && !isMet(new Rights(space, asker), OF_PEOPLE.added)) {
    throw new NotAllowedError('Only someone who may invite people brings a new one in');
  }
  const given = accessKept(judging, was, sent);
  const kept = backIn(space, was, { ...given, state: stateKept(was, given.state, hasComeIn) });
  refuseBeyond(judging, asker, { was, now: kept });
  return kept;
}

/**
 * The member as an invitation by the asker, by their email, keeps them.
 *
 * @remarks
 * One sent again gives the whole access again, so it is judged as one given from nothing; and it stands in place of
 * the seat that is there, so what it takes from that one is judged as a save of it is.
 *
 * @throws NotAllowedError when the asker may not invite or give access, as {@link changeMember}, or, whatever the
 * seat's state, when it is closed to the asker.
 */
export function inviteMember(judging: Judging, by: string, member: WorkspaceMember): WorkspaceMember {
  const asker = inviterFor(judging, by);
  const sent = memberKept(judging.roster, member);
  const told = seatTold(judging, asker, sent.email);
  const kept = accessKept(judging, told, sent);
  refuseBeyond(judging, asker, { was: null, now: kept });
  if (told === null && memberFor(judging.roster, sent.email) !== null)
    throw new NotAllowedError('The access of the person at this address is not yours to give');
  refuseBeyond(judging, asker, { was: told, now: kept });
  return kept;
}

/** The person at this address as the asker is told of them: null for nobody, and for a seat closed to them. */
export function seatTold({ roster, space }: Judging, asker: WorkspaceMember, email: string): WorkspaceMember | null {
  const member = memberFor(roster, email);
  return member !== null && isSeatTold(new Rights(space, asker), member) ? member : null;
}
