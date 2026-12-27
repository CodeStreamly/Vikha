// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the server keeps of a person's access as GanttApp's forms say it: roles on projects, and exceptions to them.
 *
 * @remarks
 * The server keeps one role, the areas set by hand over it and the projects. A form that asks for more than that is
 * refused as a whole (#439, #442). Another role brings its own areas; of the exceptions left beside it, one the role
 * before only stood for never opens the new one further.
 */
import { ROLE_TEMPLATES, type AccessArea, type AccessLevel, type AccessRole, type MemberRights } from '@vikha/domain';
import type { MemberException, MemberRole, RoleKind, WorkspaceMember } from '../../../design-system/index.d.ts';

/** GanttApp's reading of a member told by one role and areas, and the kinds of data its exceptions are told by. */
export interface RolesReading {
  /** The same access as roles and exceptions. */
  readonly kept: (member: WorkspaceMember) => WorkspaceMember | null;
  readonly KINDS: readonly { readonly id: RoleKind; readonly area: AccessArea }[];
}

/** The roles the server keeps that a form may give; a client's are what is opened to them, which it does not keep. */
const GIVEN = ['manager', 'member', 'finance'] as const;

/** An access the server has no way to keep yet; the message is for the person who chose it. */
class NotKeptError extends Error {
  override readonly name = 'NotKeptError';
}

/** A role of a form with its projects, when the server keeps a role of that name; else null. */
function roleKept({ role: named, projects }: MemberRole): (MemberRole & { role: (typeof GIVEN)[number] }) | null {
  const role = GIVEN.find((name) => name === named);
  return role === undefined ? null : { role, projects };
}

/**
 * The areas set by hand over another role, for the exceptions a member had under the one before it.
 *
 * @remarks
 * An exception is told by what the member could do before. An area set by hand stays so while an exception speaks of it;
 * one that came with the role before stays as it was where the role given would open it further.
 */
function areasUnder(
  role: AccessRole,
  before: WorkspaceMember,
  named: readonly AccessArea[],
): Partial<Record<AccessArea, AccessLevel>> {
  const [was, given] = [ROLE_TEMPLATES[before.role].areas, ROLE_TEMPLATES[role].areas];
  return named.reduce<Partial<Record<AccessArea, AccessLevel>>>((kept, area) => {
    const level = before.access?.areas?.[area] ?? (given[area] === 'edit' ? was[area] : null);
    return level === null ? kept : { ...kept, [area]: level };
  }, {});
}

/** The access set by hand that stays once these exceptions are saved: none without one, else what they stood for. */
function handSet(
  { role, except }: { readonly role: (typeof GIVEN)[number]; readonly except: readonly MemberException[] },
  before: WorkspaceMember | null,
  roles: RolesReading,
): WorkspaceMember['access'] {
  if (except.length === 0) return {};
  if (before === null || JSON.stringify(roles.kept(before)?.except) !== JSON.stringify(except)) {
    throw new NotKeptError('Vikha does not keep an exception to a role yet; nothing was changed');
  }
  if (role === before.role) return before.access;
  const told = new Set(except.flatMap(({ can }) => Object.keys(can)));
  const named = roles.KINDS.filter(({ id }) => told.has(id)).map(({ area }) => area);
  return { areas: areasUnder(role, before, named) };
}

/**
 * The role and the access the server is to keep for a member as a form gives them, `before` as they are kept now.
 *
 * @throws NotKeptError when the server cannot keep exactly that.
 */
export function accessKept(
  given: Pick<WorkspaceMember, 'role' | 'access' | 'roles' | 'except'>,
  before: WorkspaceMember | null,
  roles: RolesReading,
): Pick<MemberRights, 'role' | 'access'> {
  if (given.roles === undefined) return { role: given.role, access: given.access ?? {} };
  const [one = null, ...others] = given.roles.map(roleKept);
  if (one === null || others.length > 0) {
    throw new NotKeptError('Vikha keeps one role for a person yet: manager, member or finance; nothing was changed');
  }
  return {
    role: one.role,
    access: { ...handSet({ role: one.role, except: given.except ?? [] }, before, roles), projects: one.projects },
  };
}
