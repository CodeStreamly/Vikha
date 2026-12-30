// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories for the rules of roles: a workspace of three projects with one team, a role of its own, and a member kept
 * either way, each fresh and overridden only in what a test asserts.
 *
 * @remarks
 * Dana and Omar are on the site, Nadia on the app, nobody on the CRM; Dana leads a team with Lee in it. The defaults are
 * pinned by `roleFactories.test.ts`.
 */
import type { ProjectsSeen } from '../src/access.ts';
import type {
  WorkspaceMember,
  MemberByRoles,
  RoleException,
  RoleGiven,
  RoleMember,
  RoleSpace,
} from '../src/memberRoles.ts';
import { ROLE_KINDS, type RoleAct, type RoleKind, type RoleWhose } from '../src/roleKinds.ts';
import { roleRow, type Role, type RoleOpens, type RoleRows } from '../src/roles.ts';
import { inventPerson } from './invented.ts';

/** A role of the workspace's own that opens nothing. */
export function makeRole(over: Partial<Role> = {}): Role {
  return { id: 'R-1', name: 'Analyst', can: {}, ...over };
}

/** One row ticked: the acts of a kind, on the role's projects unless said otherwise. */
export function rowOf(kind: RoleKind, acts: readonly RoleAct[], whose: RoleWhose = 'projects'): RoleRows {
  return { [kind]: { do: acts, whose } };
}

/** The kinds a role opens, each with its acts and its reach. */
export function opened(role: RoleOpens): string[] {
  const rows = ROLE_KINDS.map((kind) => ({ id: kind.id, ...roleRow(role, kind) }));
  return rows.filter((row) => row.do.length > 0).map((row) => `${row.id} ${row.do.join(' ')} @${row.whose}`);
}

/** The workspace of the site, the app and the CRM, with no role changed. */
export function makeRoleSpace(over: Partial<RoleSpace> = {}): RoleSpace {
  return {
    roles: [],
    projects: [
      { id: 'site', people: ['dana', 'omar'] },
      { id: 'app', people: ['nadia'] },
      { id: 'crm', people: [] },
    ],
    teams: [{ lead: 'dana', members: ['dana', 'lee'] }],
    people: ['dana', 'nadia', 'omar', 'lee'],
    ...over,
  };
}

/** A role given on these projects, on every one unless said. */
export function on(role: string, projects: ProjectsSeen = 'all'): RoleGiven {
  return { role, projects };
}

/** An exception on these projects. */
export function apart(projects: ProjectsSeen, can: RoleRows): RoleException {
  return { projects, can };
}

/** Who Dana is, in the workspace, and the word she is kept by. */
function makeSeat(): Pick<MemberByRoles, 'email' | 'person' | 'role' | 'state'> {
  return { email: inventPerson().email, person: 'dana', role: 'member', state: 'active' };
}

/** Dana, in the workspace, kept by roles and with none. */
export function makeRoleMember(over: Partial<MemberByRoles> = {}): MemberByRoles {
  return { ...makeSeat(), roles: [], except: [], ...over };
}

/** Dana, in the workspace, kept by the name of the ready role Member with nothing set by hand. */
export function makeNamedMember(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return { ...makeSeat(), access: {}, ...over };
}

/** The workspace's owner. */
export function makeOwner(): RoleMember {
  return makeRoleMember({ person: 'olga', role: 'owner' });
}
