// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which people of the workspace, and what of their access, one person is told: in the list of its members, beside a
 * connected AI client and in the settings' team alike.
 *
 * @security the people of a workspace - the whole of it goes to who sees its roles or settings; anybody else is told of
 * their own seat, and of the others by their cards, with no project whose team is closed to them
 */
import { rolesKept, type Role, type WorkspaceMember } from '@vikha/domain';
import type { Rights } from './rights.ts';
import { givenTold, isTeamTold, type SeatTold } from './rolesTold.ts';

/** A person of the workspace: their address and their place on the team, null for none. */
type Seat = Pick<WorkspaceMember, 'email' | 'person'>;

/** Whether the seat is that of the one with these rights. */
function isOwn(rights: Rights, { email, person }: Seat): boolean {
  const isTheirs = rights.email !== '' && email.toLowerCase() === rights.email;
  return isTheirs || (person !== null && person === rights.person);
}

/** Whether one with these rights is told who has this seat. */
export function isSeatTold(rights: Rights, seat: Seat): boolean {
  return isTeamTold(rights) || isOwn(rights, seat) || rights.mayFor('people', 'see', seat.person);
}

/**
 * Another's seat as one who sees neither the roles nor the settings is told of it: their role on the projects whose
 * team is open to the reader, and nothing of what was set by hand; null when there is none, or they left.
 *
 * @remarks
 * The owner's is what it is.
 */
function seatCut(member: WorkspaceMember, { roles, rights }: SeatsAsked): WorkspaceMember | null {
  if (member.role === 'owner') return member;
  const given = rolesKept(roles, member).roles.map(({ projects }) => projects);
  const isOpen = (project: string): boolean => rights.may('team', 'see', project);
  const named = given.filter((projects) => projects !== 'all');
  const open = named.length < given.length ? 'all' : named.flat().filter(isOpen);
  if (member.state === 'left' || open.length === 0 || !rights.may('team', 'see')) return null;
  return { ...member, access: member.access.projects === undefined ? {} : { projects: open } };
}

/** Who is told of the seats, and the roles the workspace keeps. */
interface SeatsAsked {
  readonly roles: readonly Role[];
  readonly rights: Rights;
}

/** The members as one with these rights is told of them, each with what they were given. */
export function membersSeen(members: readonly WorkspaceMember[], asked: SeatsAsked): SeatTold[] {
  const { roles, rights } = asked;
  const seats = isTeamTold(rights)
    ? members
    : members
        .filter((member) => isSeatTold(rights, member))
        .map((member) => (isOwn(rights, member) ? member : seatCut(member, asked)))
        .filter((member) => member !== null);
  return seats.map((member) => ({ ...member, ...givenTold(roles, member) }));
}
