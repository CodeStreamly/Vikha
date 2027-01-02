// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The areas set by hand of somebody given a role of the workspace's own.
 *
 * @remarks
 * Beside such a role an area is only closed by hand ({@link rolesKept}), so what one opened beside a ready role stays as
 * an exception by the kinds of data, as it does when a role is removed.
 *
 * @security whoever gives somebody their rights - an area opened by hand is kept as it reaches now or refused, never
 * dropped and never widened
 */
import { canonical, isReadyRole, rolesKept, type Role, type WorkspaceMember } from '@vikha/domain';
import { NotAllowedError } from './members.ts';

/** Whether an area is opened by hand. */
function opensByHand({ access: { areas = {} } }: WorkspaceMember): boolean {
  return Object.values(areas).some((level) => level !== 'none');
}

/** Whether two members have the same set by hand. */
function isSetAlike(one: WorkspaceMember, other: WorkspaceMember): boolean {
  return canonical(one.access.areas) === canonical(other.access.areas);
}

/** The member as they are now, when what is sent was set by hand beside a ready role of theirs; null otherwise. */
function besideReady(was: WorkspaceMember | null, sent: WorkspaceMember): WorkspaceMember | null {
  return was !== null && isReadyRole(was.role) && isSetAlike(was, sent) ? was : null;
}

/**
 * The member with what is opened by hand kept in a way that holds beside their role; `was` as they are now, null for none.
 *
 * @throws NotAllowedError when an area is opened beside a role of the workspace's own to one who does not have it so
 * from a ready role: there is nowhere to keep it.
 */
export function byHandKept(
  roles: readonly Role[],
  was: WorkspaceMember | null,
  sent: WorkspaceMember,
): WorkspaceMember {
  if (isReadyRole(sent.role) || !opensByHand(sent)) return sent;
  if (was?.role === sent.role && isSetAlike(was, sent)) return sent;
  const before = besideReady(was, sent);
  if (before === null) {
    throw new NotAllowedError('Vikha does not keep an area opened by hand beside a role of the workspace’s own yet');
  }
  const { projects } = sent.access;
  const { except } = rolesKept(roles, { ...before, access: sent.access });
  return { ...sent, access: { ...(projects === undefined ? {} : { projects }), except } };
}
