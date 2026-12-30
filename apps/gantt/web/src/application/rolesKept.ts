// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the server keeps of a person's access as GanttApp's forms say it: roles on projects, and exceptions to them.
 *
 * @remarks
 * The server keeps one role, the areas set by hand over it and the projects. A form that asks for more than that is
 * refused as a whole (#439, #442). Another role brings its own areas; an area set by hand stays while the form's
 * exceptions speak of it.
 */
import type { AccessArea, MemberRights } from '@vikha/domain';
import type {
  MemberException,
  MemberRole,
  RoleKind,
  VikhaKit,
  WorkspaceMember,
} from '../../../design-system/index.d.ts';

/** GanttApp's reading of a member told by one role and areas, and the kinds of data its exceptions are told by. */
export interface RolesReading {
  /** The same access as roles and exceptions. */
  readonly kept: (member: WorkspaceMember) => WorkspaceMember | null;
  readonly KINDS: readonly { readonly id: RoleKind; readonly area: AccessArea }[];
}

/** GanttApp's reading of members in a workspace with no roles of its own, which the server does not keep yet (#440). */
export function readingOf(roles: Pick<VikhaKit['GanttRoles'], 'KINDS' | 'kept'>): RolesReading {
  return { KINDS: roles.KINDS, kept: (member) => roles.kept({}, member) };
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

/** The access set by hand that stays once these exceptions are saved: none without one, else the areas they speak of. */
function handSet(
  except: readonly MemberException[],
  before: WorkspaceMember | null,
  roles: RolesReading,
): WorkspaceMember['access'] {
  if (except.length === 0) return {};
  if (before === null || JSON.stringify(roles.kept(before)?.except) !== JSON.stringify(except)) {
    throw new NotKeptError('Vikha does not keep an exception to a role yet; nothing was changed');
  }
  const told = new Set(except.flatMap(({ can }) => Object.keys(can)));
  const named = new Set<string>(roles.KINDS.filter(({ id }) => told.has(id)).map(({ area }) => area));
  return { areas: Object.fromEntries(Object.entries(before.access?.areas ?? {}).filter(([area]) => named.has(area))) };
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
    access: { ...handSet(given.except ?? [], before, roles), projects: one.projects },
  };
}
