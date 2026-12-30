// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * People's rights for the tests, made as the server makes them: a member of a workspace, over its projects and people.
 *
 * @remarks
 * A workspace a test does not describe has the projects the member is given, with nobody on them.
 */
import {
  readyRole,
  workspaceMember,
  type ProjectsSeen,
  type Role,
  type RoleException,
  type RoleRows,
  type RoleSpace,
} from '@vikha/domain';
import type { Roster } from '../src/domain/members.ts';
import type { Judging } from '../src/domain/seatChanges.ts';
import { Rights, spaceOf, type PlanGround } from '../src/domain/rights.ts';
import { ACCESS_AREAS, type Access, type AccessRole } from './setAreas.ts';

/** Who has the rights, and where: a manager of every project nobody knows on the plan, unless said. */
interface RightsAsked {
  readonly role?: AccessRole;
  readonly projects?: ProjectsSeen;
  readonly areas?: Partial<Access['areas']>;
  readonly person?: string | null;
  readonly ground?: PlanGround;
}

/** The site with Dana on it, the app with Lee, and Kim on no project. */
export const TWO_PROJECTS: PlanGround = {
  projects: [
    { id: 'site', team: ['dana'] },
    { id: 'app', team: ['lee'] },
  ],
  people: [{ id: 'dana' }, { id: 'lee' }, { id: 'kim' }],
};

/** The space of a workspace with these projects alone. */
export function spaceWith(projects: ProjectsSeen | undefined): RoleSpace {
  const known = projects === undefined || projects === 'all' ? [] : projects;
  return { roles: [], people: [], projects: known.map((id) => ({ id, people: [] })) };
}

/** The rights of a member with this role, on these projects, these areas set by hand. */
export function makeRights({ role = 'manager', person = null, ...asked }: RightsAsked = {}): Rights {
  const { projects, areas, ground } = asked;
  const access = { ...(projects === undefined ? {} : { projects }), ...(areas === undefined ? {} : { areas }) };
  const space = ground === undefined ? spaceWith(projects) : spaceOf(ground, []);
  return new Rights(space, workspaceMember({ email: '', person, role, access }));
}

/** A manager who also has everybody's cards and gives and takes roles. */
export const GIVING: Role = {
  ...readyRole('manager'),
  can: {
    ...readyRole('manager').can,
    people: { do: ['see', 'create', 'change', 'delete'], whose: 'projects' },
    roles: { do: ['see', 'change'], whose: 'all' },
  },
};

/** A change of these people is judged in a workspace with these projects, whose managers give and take roles. */
export function judged(roster: Roster, projects: readonly string[] = [], roles: readonly Role[] = [GIVING]): Judging {
  return { roster, space: { ...spaceWith(projects), roles }, hasComeIn: false };
}

/** The rights of a member with exactly these areas, on these projects. */
export function rightsTo(access: Access, person: string | null = null, ground?: PlanGround): Rights {
  return makeRights({ role: 'member', ...access, person, ...(ground === undefined ? {} : { ground }) });
}

/** The rights to do everything on these projects alone. */
export function rightsOn(projects: ProjectsSeen, ground?: PlanGround): Rights {
  const areas = Object.fromEntries(ACCESS_AREAS.map((area) => [area, 'edit' as const]));
  return makeRights({ projects, areas, ...(ground === undefined ? {} : { ground }) });
}

/** The rights of this person, or of somebody not on the plan, who has each of these rows by a role of its own on its projects. */
export function rightsByEach(
  rows: readonly (readonly [RoleRows, ProjectsSeen])[],
  ground: PlanGround,
  person: string | null = null,
): Rights {
  const roles = rows.map(([can], at): Role => ({ id: `R-${String(at)}`, name: 'Own', can }));
  const given = rows.map(([, projects], at) => ({ role: `R-${String(at)}`, projects }));
  const kept = { email: '', person, state: 'active' as const, role: 'member' as const, except: [] };
  return new Rights(spaceOf(ground, roles), { ...kept, roles: given });
}

/** The rights of whoever has this role of the workspace's own on these projects, with what is different for them. */
export function rightsBy(
  role: Role,
  ground: PlanGround,
  over: { projects?: ProjectsSeen; person?: string; except?: readonly RoleException[] } = {},
): Rights {
  const { projects = 'all', person = null, except = [] } = over;
  const given = { email: '', person, state: 'active' as const, role: 'member' as const, except };
  return new Rights(spaceOf(ground, [role]), { ...given, roles: [{ role: role.id, projects }] });
}
