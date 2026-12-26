// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the server keeps of a person's access as GanttApp's forms say it: roles on projects, and exceptions to them.
 *
 * @remarks
 * The server keeps one role, the areas set by hand over it and the projects. What says more than that is refused as a
 * whole, so a person is never kept with another access than the one chosen (#439, #442).
 */
import type { MemberRights } from '@vikha/domain';
import type { MemberException, MemberRole, WorkspaceMember } from '../../../design-system/index.d.ts';

/** GanttApp's reading of a member told by one role and areas: the same access as roles and exceptions. */
export interface RolesReading {
  readonly kept: (member: WorkspaceMember) => WorkspaceMember | null;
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

/** The access set by hand that stays once these exceptions are saved: none without one, else what they stood for. */
function handSet(
  except: readonly MemberException[],
  before: WorkspaceMember | null,
  roles: RolesReading,
): WorkspaceMember['access'] {
  if (except.length === 0) return {};
  if (before === null || JSON.stringify(roles.kept(before)?.except) !== JSON.stringify(except)) {
    throw new NotKeptError('Vikha does not keep an exception to a role yet; nothing was changed');
  }
  return before.access;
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
  return { role: one.role, access: { ...handSet(given.except ?? [], before, roles), projects: one.projects } };
}
