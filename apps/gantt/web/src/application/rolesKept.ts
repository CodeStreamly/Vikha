// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the server keeps of a person's access as GanttApp's forms say it: roles on projects, and exceptions to them.
 *
 * @remarks
 * The server keeps one role of the workspace, the areas set by hand over it and the projects. A form that asks for more
 * than that is refused as a whole (#439, #442). Another role brings its own areas; an area set by hand stays while the
 * form's exceptions speak of it.
 */
import type { AccessArea, MemberRights } from '@vikha/domain';
import type {
  MemberException,
  MemberRole,
  RoleKind,
  VikhaKit,
  WorkspaceMember,
  WorkspaceRole,
} from '../../../design-system/index.d.ts';

/** The workspace's roles as last told: the ready ones it changed, and its own; null while the server keeps none. */
export class RolesHeld {
  #roles: WorkspaceRole[] | null = null;

  /** The roles now. */
  now(): WorkspaceRole[] | null {
    return this.#roles;
  }

  /** Take these up. */
  keep(roles: WorkspaceRole[] | null): void {
    this.#roles = roles;
  }
}

/** GanttApp's reading of a member and of the workspace's roles. */
export interface RolesReading {
  /** The same access as roles and exceptions. */
  readonly kept: (member: WorkspaceMember) => WorkspaceMember | null;
  /** Whether the workspace has a role of this id that is a client's. */
  readonly isClients: (role: string) => boolean;
  /** The kinds of data exceptions are told by. */
  readonly KINDS: readonly { readonly id: RoleKind; readonly area: AccessArea }[];
  /** The roles it is read with. */
  readonly held: RolesHeld;
}

/** GanttApp's reading of members with the roles the workspace has at each call. */
export function readingOf(roles: Pick<VikhaKit['GanttRoles'], 'KINDS' | 'kept' | 'opensBy'>): RolesReading {
  const held = new RolesHeld();
  const space = (): { roles: WorkspaceRole[] } => ({ roles: held.now() ?? [] });
  return {
    KINDS: roles.KINDS,
    kept: (member) => roles.kept(space(), member),
    isClients: (role) => roles.opensBy(space(), role)?.client === true,
    held,
  };
}

/** An access the server has no way to keep yet; the message is for the person who chose it. */
class NotKeptError extends Error {
  override readonly name = 'NotKeptError';
}

/** What a member was given, in the words of a form. */
type Given = Pick<WorkspaceMember, 'role' | 'access' | 'roles' | 'except' | 'roleGone'>;

/** A member as the server keeps them now, and as GanttApp is shown them. */
export interface StoodBefore {
  readonly kept: Pick<MemberRights, 'role' | 'access'>;
  readonly shown: WorkspaceMember;
}

/** Whether two of a form's lists say the same. */
function isSame(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** What was set by hand that stays once these exceptions are saved: none without one, else what they speak of. */
function handSet(
  except: readonly MemberException[],
  before: StoodBefore | null,
  roles: RolesReading,
): MemberRights['access'] {
  if (except.length === 0) return {};
  if (before === null || !isSame(roles.kept(before.shown)?.except, except)) {
    throw new NotKeptError('Vikha does not keep an exception to a role yet; nothing was changed');
  }
  const told = new Set(except.flatMap(({ can }) => Object.keys(can)));
  const named = new Set<string>(roles.KINDS.filter(({ id }) => told.has(id)).map(({ area }) => area));
  const { areas = {}, except: left } = before.kept.access;
  return {
    areas: Object.fromEntries(Object.entries(areas).filter(([area]) => named.has(area))),
    ...(left === undefined ? {} : { except: left }),
  };
}

/** Whether a form gives what the member has: they are removed, or brought back, the role gone meanwhile too. */
function isAsBefore({ roles: given, except = [], roleGone }: Given, before: StoodBefore, roles: RolesReading): boolean {
  if (roleGone === true && given?.length === 0) return true;
  const stood = roles.kept(before.shown);
  return isSame([stood?.roles, stood?.except ?? []], [given, except]);
}

/** The one role given, when it is the team's: several, none and a client's have nowhere to be kept. */
function oneOfTeam([one, ...others]: readonly MemberRole[], roles: RolesReading): MemberRole {
  if (one === undefined || others.length > 0 || roles.isClients(one.role)) {
    throw new NotKeptError('Vikha keeps one role of the team for a person yet; nothing was changed');
  }
  return one;
}

/**
 * The role and the access the server is to keep for a member as a form gives them, `before` as they are now.
 *
 * @throws NotKeptError when the server cannot keep exactly that.
 */
export function accessKept(
  given: Given,
  before: StoodBefore | null,
  roles: RolesReading,
): Pick<MemberRights, 'role' | 'access'> {
  if (given.roles === undefined) return { role: given.role, access: given.access ?? {} };
  if (before !== null && isAsBefore(given, before, roles)) return before.kept;
  const one = oneOfTeam(given.roles, roles);
  return { role: one.role, access: { ...handSet(given.except ?? [], before, roles), projects: one.projects } };
}
