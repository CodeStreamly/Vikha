// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who may change somebody's access or invite them, and what a change makes of their seat (`members.ts` says who they
 * are).
 */
import {
  assigns,
  passes,
  type AccessFinding,
  type MemberState,
  type RoleSpace,
  type WorkspaceMember,
} from '@vikha/domain';
import { memberFor, NotAllowedError, type Roster } from './members.ts';
import { knownAs } from './ownerAddresses.ts';
import { Rights } from './rights.ts';
import { isSeatTold } from './seatsSeen.ts';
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
  [kind, act]: readonly ['roles', 'change'] | readonly ['people', 'create'],
): WorkspaceMember {
  const asker = memberFor(roster, by);
  if (asker === null || !new Rights(space, asker).may(kind, act)) {
    throw new NotAllowedError('Only someone who may edit the team changes a person’s access');
  }
  return asker;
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

/**
 * Refuses a change that gives or takes what is not the asker's to give; the owner gives anything the workspace has.
 *
 * @throws NotAllowedError when the asker changes their own access or anybody's without the right to, when the
 * workspace has no such role, or with the first thing the change gives or takes that they do not have.
 */
function refuseBeyond({ space }: Judging, asker: WorkspaceMember, { was, now }: SeatMove): void {
  if (now.email === asker.email) throw new NotAllowedError('Nobody changes their own access; the owner does');
  if (!assigns(space, asker, now)) {
    throw new NotAllowedError('Only someone who may edit the team changes a person’s access');
  }
  const [found] = passes(space, asker, { was, now });
  if (found === undefined) return;
  if ('role' in found) throw new NotAllowedError(`This workspace has no role to give called ${found.role}`);
  const isGiven = passes(space, asker, { was: null, now }).length > 0;
  const why = isGiven
    ? 'Nobody grants more than they hold themselves'
    : 'Nobody changes someone who holds more than they do';
  throw new NotAllowedError(`${why}: ${findingTold(found)}`);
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
  const asker = askerFor(judging, by, ['roles', 'change']);
  const sent = memberKept(judging.roster, member);
  const was = memberFor(judging.roster, sent.email);
  if (was === null && !new Rights(judging.space, asker).may('people', 'create')) {
    throw new NotAllowedError('Only someone who may invite people brings a new one in');
  }
  const kept = { ...sent, state: stateKept(was, sent.state, judging.hasComeIn) };
  refuseBeyond(judging, asker, { was, now: kept });
  return kept;
}

/** The person at this address as the asker, by their email, is told of them: null for nobody, and for a seat closed to them. */
export function seatTold({ roster, space }: Judging, by: string, email: string): WorkspaceMember | null {
  const [asker, member] = [memberFor(roster, by), memberFor(roster, email)];
  return member !== null && isSeatTold(new Rights(space, asker), member) ? member : null;
}

/**
 * The member as an invitation by the asker, by their email, keeps them: judged as a change of their access is, one sent
 * again too, since it gives the access again.
 *
 * @throws NotAllowedError when the asker may not invite, as {@link changeMember}, or, whatever the seat's state, when
 * it is closed to the asker.
 */
export function inviteMember(judging: Judging, by: string, member: WorkspaceMember): WorkspaceMember {
  const asker = askerFor(judging, by, ['people', 'create']);
  const kept = memberKept(judging.roster, member);
  const [was, told] = [memberFor(judging.roster, kept.email), seatTold(judging, by, kept.email)];
  refuseBeyond(judging, asker, { was: told, now: kept });
  if (was !== null && told === null)
    throw new NotAllowedError('The access of the person at this address is not yours to give');
  return kept;
}
