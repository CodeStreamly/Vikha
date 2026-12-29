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
 * rules; who may change them is `seatChanges.ts`, whom each person is told of `seatsSeen.ts`.
 */
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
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
