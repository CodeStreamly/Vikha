// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a member's record becomes when their roles are given, taken with a role that goes, or brought back.
 *
 * @remarks
 * The word they are kept by (`role`) is always worked out from their roles, and the areas and projects set by hand
 * (`access`) are left behind: from then on they are kept by roles.
 */
import {
  covers,
  isClientMember,
  rolesKept,
  type MemberByRoles,
  type MemberRoles,
  type RoleException,
  type RoleGiven,
  type RoleMember,
  type RoleSpace,
} from './memberRoles.ts';
import { gives, hasRoleOn } from './rights.ts';
import { ROLE_KINDS } from './roleKinds.ts';
import { roleOpens, type Role } from './roles.ts';

/** One role in place of another; null for none. */
export interface RoleMove {
  readonly from: string;
  readonly to: string | null;
}

/** The record of the same person with these roles, kept by the word given; what was set by hand is not in it. */
function keptBy(member: RoleMember, word: string, { roles, except }: MemberRoles): MemberByRoles {
  const { email, person, state } = member;
  return { email, person, state, role: word, roles, except };
}

/** The word a member with these roles is kept by; with none that the workspace has, as they were. */
function wordOf(roles: readonly Role[], member: RoleMember, given: readonly RoleGiven[]): string {
  const word = isClientMember(roles, member) ? 'client' : 'member';
  const isClient = isClientMember(roles, keptBy(member, word, { roles: given, except: [] }));
  return isClient ? 'client' : 'member';
}

/** A member given these roles and exceptions in place of all they had; an exception stays only where a role does. */
export function memberGiven(space: RoleSpace, member: RoleMember, { roles, except }: MemberRoles): MemberByRoles {
  const isRoleOn = (project: string): boolean => roles.some(({ projects }) => covers(projects, project));
  const left = except
    .map((one) => (one.projects === 'all' ? one : { ...one, projects: one.projects.filter(isRoleOn) }))
    .filter(({ projects, can }) => roles.length > 0 && projects.length > 0 && Object.keys(can).length > 0);
  const kept = keptBy(member, wordOf(space.roles, member, roles), { roles, except: left });
  const isStillGone = roles.length === 0 && 'roles' in member && member.roleGone === true;
  return isStillGone ? { ...kept, roleGone: true } : kept;
}

/** Whether an exception takes something away from the member on the project: without it they would have more there. */
function isTaking(space: RoleSpace, member: MemberByRoles, at: { stands: RoleException; project: string }): boolean {
  const without = { ...member, except: member.except.filter((one) => one !== at.stands) };
  return ROLE_KINDS.filter(({ id }) => at.stands.can[id] !== undefined).some(({ id, acts }) =>
    acts.some((act) => {
      const ask = { kind: id, act, project: at.project };
      return gives(space, member, ask).length === 0 && gives(space, without, ask).length > 0;
    }),
  );
}

/**
 * A member given their access back, with the roles that the workspace still has; with every one there, as they were.
 *
 * @remarks
 * With no role left they see nothing until one is given (`roleGone`). An exception stays where a role does, and where
 * it takes something away.
 */
export function memberBack(space: RoleSpace, member: RoleMember): RoleMember {
  const kept = rolesKept(space.roles, member);
  const roles = kept.roles.filter(({ role }) => roleOpens(space.roles, role) !== null);
  if (member.role === 'owner' || roles.length === kept.roles.length) return member;
  const word = isClientMember(space.roles, member) ? 'client' : 'member';
  if (roles.length === 0) return { ...keptBy(member, word, { roles, except: [] }), roleGone: true };
  const active: MemberByRoles = { ...keptBy(member, word, { roles, except: kept.except }), state: 'active' };
  const isKeptOn = (stands: RoleException, project: string): boolean =>
    hasRoleOn(space, active, project) || isTaking(space, active, { stands, project });
  const except = kept.except
    .map((one) => (one.projects === 'all' ? one : { ...one, projects: one.projects.filter((id) => isKeptOn(one, id)) }))
    .filter(({ projects }) => projects.length > 0);
  return keptBy(member, word, { roles, except });
}

/** The roles with one more; one that is there already is on the projects of the two. */
function withRole(roles: readonly RoleGiven[], given: RoleGiven): RoleGiven[] {
  const there = roles.find(({ role }) => role === given.role);
  if (!there) return [...roles, given];
  const isEverywhere = there.projects === 'all' || given.projects === 'all';
  const projects = isEverywhere ? ('all' as const) : [...new Set([...there.projects, ...given.projects])];
  return roles.map((one) => (one === there ? { role: given.role, projects } : one));
}

/**
 * A member with another role in place of one, or without it; one who does not have it stays as they are.
 *
 * @remarks
 * A client who becomes one of the team leaves their exceptions behind: they said what was open to a client.
 */
export function memberMoved(space: RoleSpace, member: RoleMember, { from, to }: RoleMove): RoleMember {
  const kept = rolesKept(space.roles, member);
  if (!kept.roles.some(({ role }) => role === from)) return member;
  const roles = kept.roles
    .flatMap(({ role, projects }) => (role !== from ? { role, projects } : to === null ? [] : { role: to, projects }))
    .reduce<RoleGiven[]>(withRole, []);
  const word = wordOf(space.roles, member, roles);
  const isJoining = word !== 'client' && isClientMember(space.roles, member);
  return keptBy(member, word, { roles, except: isJoining ? [] : kept.except });
}
