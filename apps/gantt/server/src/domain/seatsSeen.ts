// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which people of the workspace, and what of their access, one person is told: in the list of its members, beside a
 * connected AI client and in the settings' team alike.
 *
 * @security the people of a workspace - the whole of it goes to who sees its roles or settings; anybody else is told of
 * their own seat, and of the others by their cards, with no project whose team is closed to them
 */
import { accessGiven, type WorkspaceMember } from '@vikha/domain';
import type { Rights } from './rights.ts';

/** A person of the workspace: their address and their place on the team, null for none. */
type Seat = Pick<WorkspaceMember, 'email' | 'person'>;

/** Whether one with these rights is told of every seat, whole. */
function isTeamTold(rights: Rights): boolean {
  return rights.may('roles', 'see') || rights.may('settings', 'see');
}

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
function seatCut(member: WorkspaceMember, rights: Rights): WorkspaceMember | null {
  if (member.role === 'owner') return member;
  const { projects } = accessGiven(member);
  const open = projects === 'all' ? projects : projects.filter((project) => rights.may('team', 'see', project));
  if (member.state === 'left' || open.length === 0 || !rights.may('team', 'see')) return null;
  return { ...member, access: member.access.projects === undefined ? {} : { projects: open } };
}

/** The members as one with these rights is told of them. */
export function membersSeen(members: readonly WorkspaceMember[], rights: Rights): WorkspaceMember[] {
  if (isTeamTold(rights)) return [...members];
  return members
    .filter((member) => isSeatTold(rights, member))
    .map((member) => (isOwn(rights, member) ? member : seatCut(member, rights)))
    .filter((member) => member !== null);
}
