// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Changes of a workspace's roles for the tests: the workspace they are judged in, and each change as it is asked for. */
import { readyRole, workspaceMember, type Role, type RoleRows, type WorkspaceMember } from '@vikha/domain';
import type { RoleChange } from '../src/application/ports.ts';
import { roleChanged, type RoleAsked, type RoleChanged } from '../src/domain/changingRoles.ts';
import type { Judging } from '../src/domain/seatChanges.ts';
import { makeEmail } from './factories.ts';
import { judged } from './rights.ts';

/** To see on the role's projects. */
export const SEEN = { do: ['see'], whose: 'projects' } as const;

/** Somebody of Acme by their first name, a member unless said. */
export function makeSeat(name: string, over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return workspaceMember({ email: makeEmail(name), person: null, role: 'member', ...over });
}

/** Nadia's workspace with one project, these roles and these seats. */
export function makeJudging(roles: readonly Role[], kept: readonly WorkspaceMember[] = []): Judging {
  const roster = { owner: makeEmail('nadia'), team: { timezone: 'UTC', members: [] }, kept };
  return judged(roster, ['site'], roles);
}

/** A role of the workspace's own, copied from the member's, which sees the plan. */
export function makeOwnRole(over: Partial<Role> = {}): Role {
  return { id: 'R-1', from: 'member', name: 'Analyst', can: { plan: SEEN }, ...over };
}

/** What the change by this person makes of the roles; a role that is made gets the next of these ids. */
export function changedBy(
  name: string,
  judging: Judging,
  { asked, ids = ['R-7'] }: { readonly asked: RoleAsked; readonly ids?: readonly string[] },
): RoleChanged {
  const next = ids.values();
  return roleChanged(judging, { by: makeEmail(name), asked, fresh: () => next.next().value ?? '' });
}

/** A role to be made: a copy of the member's called Analyst that sees the plan, unless said. */
export function makeAdded(
  over: { from?: string | null; name?: string; can?: RoleRows } = {},
): Extract<RoleAsked, { action: 'role.add' }> {
  return { action: 'role.add', from: 'member', name: 'Analyst', can: { plan: SEEN }, ...over };
}

/** The change of this role to this name and these ticks, opened over it as it is unless said. */
export function makeEdited(
  role: Role,
  over: { name?: string; can?: RoleRows; seen?: Pick<Role, 'name' | 'can'> } = {},
): Extract<RoleAsked, { action: 'role.edit' }> {
  return { action: 'role.edit', id: role.id, name: role.name ?? '', can: role.can, seen: role, ...over };
}

/** The return of a ready role to how it comes. */
export function makeBack(role: Role): RoleAsked {
  return { action: 'role.back', id: role.id, seen: role };
}

/** The removal of this role, its people given the other, none said unless given. */
export function makeRemoved(role: Role, to: string | null = null): RoleAsked {
  return { action: 'role.remove', id: role.id, seen: role, to };
}

/** A change of a role as the store is asked for it: Nadia's, by herself, leaving what is said. */
export function makeRoleChange(
  action: RoleChange['action'],
  judge: RoleChange['judge'],
  over: Partial<RoleChange> = {},
): RoleChange {
  const said = { by: makeEmail('nadia'), agent: null, summary: 'Changed a role', comment: '' };
  return { ...said, action, judge, ...over };
}

/** The member's role, with these ticks in place of some of its own. */
export function makeChangedReady(can: RoleRows, id: 'member' | 'client' = 'member'): Role {
  const ready = readyRole(id);
  return { ...ready, can: { ...ready.can, ...can } };
}
