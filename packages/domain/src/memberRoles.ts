// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A member's roles and exceptions, whichever way they are kept, and whether they are a client.
 *
 * @remarks
 * A member is kept either by the id of one role with what was set by hand (`access`), or by the roles given to them, each
 * on its projects, with exceptions; the rules of rights read the second form alone.
 */
import type { AccessArea, AccessLevel, MemberAccess, MemberState, ProjectsSeen } from './access.ts';
import { MINE, ROLE_KINDS, type RoleAct, type RoleKind, type RoleKindRow } from './roleKinds.ts';
import { isReadyRole, roleOpens, roleRow, type Role, type RoleRow, type RoleRows } from './roles.ts';

/** A project with the people on it: those of its own list and those a staffing need puts there. */
export interface RoleProject {
  readonly id: string;
  readonly people: readonly string[];
}

/** A team of the workspace: who leads it and who is in it. */
export interface RoleTeam {
  readonly lead: string;
  readonly members: readonly string[];
}

/** What rights are read from beside the member: the roles kept, the projects, the teams and the people. */
export interface RoleSpace {
  readonly roles: readonly Role[];
  readonly projects: readonly RoleProject[];
  /** Absent where the workspace keeps no teams. */
  readonly teams?: readonly RoleTeam[] | undefined;
  /** The ids of everybody on the team. */
  readonly people: readonly string[];
}

/** A role given to a member, and the projects it is given on. */
export interface RoleGiven {
  readonly role: string;
  readonly projects: ProjectsSeen;
}

/** Rows of a member's own that stand in place of their roles' rows on these projects. */
export interface RoleException {
  readonly projects: ProjectsSeen;
  readonly can: RoleRows;
}

/** What a member was given: their roles, and what is different for them. */
export interface MemberRoles {
  readonly roles: readonly RoleGiven[];
  readonly except: readonly RoleException[];
}

/** Who a member is, and the word they are kept by. */
interface MemberSeat {
  readonly email: string;
  /** Their id on the team; null for one not on it. */
  readonly person: string | null;
  /** `owner`, `client` or `member`; for one kept with `access`, the id of the role they have. */
  readonly role: string;
  readonly state: MemberState;
}

/** What was set by hand for a member kept by one role. */
export interface RoleAccess extends MemberAccess {
  /** What a role that is gone left them with beside the one they got for it. */
  readonly except?: readonly RoleException[] | undefined;
}

/** A person in a workspace as kept: one role by its id, what was set by hand over it, and whether they are in. */
export interface WorkspaceMember extends MemberSeat {
  readonly access: RoleAccess;
}

/** What a person may do in a workspace: their role, what was set by hand over it, and whether they are in. */
export type MemberRights = Pick<WorkspaceMember, 'role' | 'access' | 'state'>;

/** A member as kept: in, with nothing set by hand, unless the fields say otherwise. */
export function workspaceMember(
  fields: Pick<WorkspaceMember, 'email' | 'person' | 'role'> & Partial<Pick<WorkspaceMember, 'access' | 'state'>>,
): WorkspaceMember {
  return { access: {}, state: 'active', ...fields };
}

/** A member kept by the roles given to them. */
export interface MemberByRoles extends MemberSeat, MemberRoles {
  /** Every role they had is gone from the workspace, and none was given since. */
  readonly roleGone?: true | undefined;
}

/** A member, whichever way they are kept. */
export type RoleMember = WorkspaceMember | MemberByRoles;

/** An act of a kind of data, on a project; with none named, on any project there is or will be. */
export interface RoleAsk {
  readonly kind: RoleKind;
  readonly act: RoleAct;
  readonly project?: string | undefined;
}

/** The areas there are to set by hand: those the kinds of data are part of. */
export const AREAS_BY_HAND: readonly AccessArea[] = [...new Set(ROLE_KINDS.map(({ area }) => area))];

/** Stands for a project that is not there yet: only what is had on every project reaches it. */
export const PROJECT_TO_COME = '*';

/** The ids of the workspace's projects, and the one still to come. */
export function everyProject({ projects }: Pick<RoleSpace, 'projects'>): string[] {
  return [...projects.map(({ id }) => id), PROJECT_TO_COME];
}

/** Whether these projects hold this one. */
export function covers(projects: ProjectsSeen, project: string): boolean {
  return projects === 'all' || projects.includes(project);
}

/** Whether everybody on the team does this with what is about themselves. */
export function isMine({ kind, act }: RoleAsk): boolean {
  return MINE[kind]?.includes(act) === true;
}

/**
 * What an area set by hand gives of a kind of it: every act, seeing, or nothing.
 *
 * @remarks
 * A new project is more than a change of a plan, so an area gives it only beside a role that has it.
 */
function actsByHand({ id, acts }: RoleKindRow, level: AccessLevel, row: RoleRow): readonly RoleAct[] {
  if (level === 'none') return [];
  if (level === 'view') return ['see'];
  return acts.filter((act) => id !== 'plan' || act !== 'create' || row.do.includes(act));
}

/** The member's roles and exceptions; one kept by a role's name is read as that role, with an exception by each area. */
export function rolesKept(roles: readonly Role[], member: RoleMember): MemberRoles {
  if ('roles' in member) return { roles: member.roles, except: member.except };
  return member.role === 'owner' ? { roles: [], except: [] } : rolesByName(roles, member);
}

/**
 * A member kept by a role's name: that role as the workspace has it, on the projects said by hand, and an exception
 * for the kinds of each area set by hand.
 *
 * @remarks
 * With no projects said a role is on every one, a client's on none. The right to give roles is no area's. For a
 * client, and for a name that is no ready role, an area can only be closed by hand.
 */
function rolesByName(roles: readonly Role[], { role: name, access }: WorkspaceMember): MemberRoles {
  const role = isReadyRole(name) ? roleOpens(roles, name) : null;
  const isNarrow = role === null || role.client === true;
  const held = ROLE_KINDS.flatMap((kind): [RoleKind, RoleRow][] => {
    const level = access.areas?.[kind.area];
    if (level === undefined || kind.id === 'roles' || (isNarrow && level !== 'none')) return [];
    const row = roleRow(role ?? { can: {} }, kind);
    return [[kind.id, { do: actsByHand(kind, level, row), whose: row.whose }]];
  });
  const byHand: RoleException = { projects: 'all', can: Object.fromEntries(held) };
  return {
    roles: [{ role: name, projects: access.projects ?? (isNarrow ? [] : 'all') }],
    except: [...(held.length > 0 ? [byHand] : []), ...(access.except ?? [])],
  };
}

/** The workspace as far as one's own record tells it: the projects their roles are given on, and nobody on them. */
export function spaceTold(roles: readonly Role[], member: RoleMember): RoleSpace {
  const named = rolesKept(roles, member).roles.flatMap(({ projects }) => (projects === 'all' ? [] : projects));
  return { roles, projects: named.map((id) => ({ id, people: [] })), people: [] };
}

/** Whether every role given that the workspace has is a client's; one it does not have opens nothing and says nothing. */
export function isClientOnly(roles: readonly Role[], given: readonly RoleGiven[]): boolean {
  const known = given.flatMap(({ role }) => roleOpens(roles, role) ?? []);
  return known.every(({ client }) => client === true);
}

/** Whether a member is a client: by the mark of their roles, or by their word when the workspace has none of these. */
export function isClientMember(roles: readonly Role[], member: RoleMember): boolean {
  if (member.role === 'owner') return false;
  const { roles: given } = rolesKept(roles, member);
  const isKnown = given.some(({ role }) => roleOpens(roles, role) !== null);
  return isKnown ? isClientOnly(roles, given) : member.role === 'client';
}
