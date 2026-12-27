// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a person is in the workspace: its owner, a person whose role or rights were set, a member of the team, or nobody.
 *
 * @remarks
 * The owner is the one the workspace's settings name, by their account's address too; a person whose role or rights were set, who was invited or who
 * left has a kept row; anyone else of the team who can sign in (has an email) is a member. A person is one row, by their
 * email: their place on the team is always the one the team gives that address now, never the one a row was kept with, so
 * a card added or taken away changes the row's name and nothing else. Rights follow from the member by `@vikha/domain`'s
 * rules.
 */
import { accessGiven, accessOf, canDo, reachesNoFurther, workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { knownAs, placeOf } from './ownerAddresses.ts';
import { memberByEmail, type Team } from './team.ts';

/** What a workspace's people are read from: its owner's email (null before one signs in), its team, its kept rows. */
export interface Roster {
  readonly owner: string | null;
  /** The address of the owner's account beside their own; absent when they have proved none. */
  readonly ownerAccount?: string | undefined;
  /** The address of the name given back to the owner by hand; absent while none is. */
  readonly ownerName?: string | undefined;
  readonly team: Team;
  readonly kept: readonly WorkspaceMember[];
}

/** The owner as a member: on the team by either of their addresses, or off it. */
function ownerOf(roster: Roster, email: string): WorkspaceMember {
  return workspaceMember({ email, person: placeOf(roster.team, roster, email), role: 'owner' });
}

/** The kept row of this lower-case email, on the place its address has on the team now; null without one. */
function keptRow(roster: Roster, email: string): WorkspaceMember | null {
  const row = roster.kept.find((member) => member.email === email);
  return row === undefined ? null : { ...row, person: memberByEmail(roster.team, email) };
}

/** The person signing in with this email, any case: the owner, their kept row, a member of the team, or null. */
export function memberFor(roster: Roster, email: string): WorkspaceMember | null {
  const wanted = knownAs(roster, email);
  if (roster.owner === wanted) return ownerOf(roster, wanted);
  const person = memberByEmail(roster.team, wanted);
  const onTeam = person === null ? null : workspaceMember({ email: wanted, person, role: 'member' });
  return keptRow(roster, wanted) ?? onTeam;
}

/** Everyone «Team and access» lists, once each: the owner, the team who can sign in, then the kept rows off the team. */
export function rosterMembers(roster: Roster): WorkspaceMember[] {
  const { owner, team, kept } = roster;
  const emails = [owner, ...[...team.members, ...kept].map(({ email }) => email)].filter((email) => email !== null);
  return [...new Set(emails.map((email) => knownAs(roster, email)))]
    .map((email) => memberFor(roster, email))
    .filter((member) => member !== null);
}

/** A change to someone's access that its asker may not make. */
export class NotAllowedError extends Error {
  /** The error's name, as reports and the agent's answers show it. */
  override readonly name = 'NotAllowedError';
}

/**
 * Refuses a change that would reach past its asker; the owner holds everything, so nothing of theirs reaches past it.
 *
 * @throws NotAllowedError when the asker changes their own access, changes someone who holds more than they do, or
 * grants more than they hold.
 */
function refuseBeyond(roster: Roster, asker: WorkspaceMember, member: WorkspaceMember): void {
  if (member.email === asker.email) throw new NotAllowedError('Nobody changes their own access; the owner does');
  const held = accessOf(asker);
  const before = memberFor(roster, member.email);
  if (before !== null && !reachesNoFurther(accessGiven(before), held)) {
    throw new NotAllowedError('Nobody changes someone who holds more than they do');
  }
  if (!reachesNoFurther(accessGiven(member), held)) {
    throw new NotAllowedError('Nobody grants more than they hold themselves');
  }
}

/**
 * The member as they will be kept, once the asker, by their email, may make the change.
 *
 * @throws NotAllowedError when the asker may not edit the team, when someone would be made the owner, when the
 * owner's access would change, or when the change reaches past the asker's own access (`refuseBeyond`).
 */
export function changeMember(roster: Roster, by: string, member: WorkspaceMember): WorkspaceMember {
  const asker = memberFor(roster, by);
  if (asker === null || !canDo(asker, 'people', 'edit')) {
    throw new NotAllowedError('Only someone who may edit the team changes a person’s access');
  }
  if (member.role === 'owner') throw new NotAllowedError('The workspace has one owner; nobody is made the owner here');
  const email = member.email.toLowerCase();
  const kept = { ...member, email, person: memberByEmail(roster.team, email) };
  if (knownAs(roster, email) === roster.owner)
    throw new NotAllowedError('The owner’s access is all of it and is not changed');
  refuseBeyond(roster, asker, kept);
  return kept;
}
