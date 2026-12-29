// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The roles of a workspace and a member's own as they are told to a person, in the words of the page.
 *
 * @security the roles of a workspace - all of them go to who sees its roles or settings; anybody else is told of those
 * that the people told to them have
 */
import {
  isClientMember,
  isReadyRole,
  roleBy,
  rolesKept,
  type MemberRoles,
  type Role,
  type RoleMember,
  type RoleRows,
  type WorkspaceMember,
} from '@vikha/domain';
import type { Rights } from './rights.ts';

/** A role as it is told: a ready one has no name, and only a client's has the mark. */
export interface RoleTold {
  readonly id: string;
  readonly from?: string;
  readonly name?: string;
  readonly can: RoleRows;
  readonly client?: true;
}

/** The word a person's place in a workspace is told by: a role of the workspace's own is the team's or a client's. */
export type RoleWord = 'owner' | 'manager' | 'member' | 'finance' | 'client';

/** What is told of a member beside their record: the word they go by, and what they were given. */
export interface GivenTold extends MemberRoles {
  readonly word: 'owner' | 'member' | 'client';
  /** The role they have is gone from the workspace, and none was given since. */
  readonly roleGone?: true;
}

/** A member as they are told: the record as it is kept, with what they were given. */
export type SeatTold = WorkspaceMember & GivenTold;

/** The words that are told as they are kept. */
const WORDS: readonly RoleWord[] = ['owner', 'manager', 'member', 'finance', 'client'];

/** The role as it is told. */
export function roleTold({ id, from, name, can, client }: Role): RoleTold {
  return {
    id,
    ...(from === undefined ? {} : { from }),
    ...(name === null ? {} : { name }),
    can,
    ...(client === true ? { client } : {}),
  };
}

/** Whether the role is one there is a word for, so that no role kept says more of it. */
export function isRoleWord(role: string): boolean {
  return WORDS.some((word) => word === role);
}

/** The word of a role by its id, given whether it is a client's. */
export function wordOfRole(role: string, isClient: boolean): RoleWord {
  if (isClient) return 'client';
  return WORDS.find((word) => word === role && word !== 'client') ?? 'member';
}

/**
 * What the page of an invitation calls the role: a ready one's id, the name of one of the workspace's own, or the
 * member's word for one that is gone.
 */
export function roleInvited(role: string, name: string | null): string {
  return isReadyRole(role) ? role : (name ?? 'member');
}

/** The word a member's place is told by, given the roles the workspace keeps. */
export function wordOfMember(roles: readonly Role[], member: RoleMember): RoleWord {
  return wordOfRole(member.role, isClientMember(roles, member));
}

/**
 * What a member was given, in the words of the page.
 *
 * @remarks
 * The word is worked out from their role each time, never kept. A role that is gone is told with none in its place.
 */
export function givenTold(roles: readonly Role[], member: WorkspaceMember): GivenTold {
  if (member.role === 'owner') return { word: 'owner', roles: [], except: [] };
  const word = isClientMember(roles, member) ? 'client' : 'member';
  if (roleBy(roles, member.role) === null) return { word, roles: [], except: [], roleGone: true };
  return { word, ...rolesKept(roles, member) };
}

/** Whether one with these rights is told of every seat and every role, whole. */
export function isTeamTold(rights: Rights): boolean {
  return rights.may('roles', 'see') || rights.may('settings', 'see');
}

/** The roles one with these rights is told of, given the seats they are told of. */
export function rolesSeen(
  roles: readonly Role[],
  seats: readonly Pick<WorkspaceMember, 'role'>[],
  rights: Rights,
): RoleTold[] {
  const had = new Set(seats.map(({ role }) => role));
  return roles.filter(({ id }) => isTeamTold(rights) || had.has(id)).map(roleTold);
}
