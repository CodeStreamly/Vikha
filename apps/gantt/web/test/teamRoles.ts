// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's test data for «Team and access» and «Roles», invented: roles, members with what they were given, a store. */
import type { MemberRole, WorkspaceRole } from '../../design-system/index.d.ts';
import type { RoleAsked, RolesStore } from '../src/application/roles.ts';
import type { GivenTold, MembersStore, TeamMember } from '../src/application/teamPorts.ts';
import { makeEmail } from './fixtures.ts';

/** «Site lead», a role of the workspace's own that sees and changes the tasks of its projects; `over` changes some of it. */
export function makeRole(over: Partial<WorkspaceRole> = {}): WorkspaceRole {
  const can: WorkspaceRole['can'] = { tasks: { do: ['see', 'change'], whose: 'projects' } };
  return { id: 'site-lead', from: 'member', name: 'Site lead', can, ...over };
}

/** What a member of the team was given: the ready Member on every project; `over` changes some of it. */
export function makeGiven(over: Partial<GivenTold> = {}): GivenTold {
  return { word: 'member', roles: [{ role: 'member', projects: 'all' }], except: [], ...over };
}

/** Dana on the team as `dev-1`, as the server keeps her and tells what she was given; `over` changes some of it. */
export function makeTeamMember(over: Partial<TeamMember> = {}): TeamMember {
  const kept = { email: makeEmail('dana'), person: 'dev-1', role: 'member', access: {}, state: 'active' } as const;
  return { ...kept, given: makeGiven(), ...over };
}

/** The workspace's owner, on the team as `pm-1`. */
export function makeOwner(): TeamMember {
  const given = makeGiven({ word: 'owner', roles: [] });
  return makeTeamMember({ email: makeEmail('nadia'), person: 'pm-1', role: 'owner', given });
}

/** What the member is told to have once their role and access are kept so. */
function toldOf(member: TeamMember): TeamMember {
  if (member.role === 'owner') return member;
  const { projects = 'all' } = member.access;
  const roles: MemberRole[] = [{ role: member.role, projects: projects === 'all' ? projects : [...projects] }];
  return { ...member, given: makeGiven({ roles }) };
}

/** A server's members and roles in memory, with every change of a role asked of it. */
export interface FakeTeam {
  readonly members: MembersStore;
  readonly roles: RolesStore;
  readonly asked: RoleAsked[];
}

/** A fake of the server that keeps Nadia, the owner, and Dana, and names a role made `role-1`. */
export function fakeTeam(): FakeTeam {
  let kept = [makeOwner(), makeTeamMember()];
  let roles: WorkspaceRole[] = [];
  const asked: RoleAsked[] = [];
  const list: MembersStore['list'] = () => Promise.resolve({ members: kept, roles });
  return {
    asked,
    members: {
      list,
      save: (member) => {
        kept = kept.map((one) => (one.email === member.email ? toldOf({ ...one, ...member }) : one));
        return list();
      },
    },
    roles: {
      change: ({ role, change }) => {
        asked.push({ role, change });
        const made: WorkspaceRole = { ...role, id: change.action === 'role.add' ? 'role-1' : role.id };
        roles = roles.filter(({ id }) => id !== made.id);
        if (change.action === 'role.add' || change.action === 'role.edit') roles = [...roles, made];
        kept = kept.map((one) =>
          one.role === made.id && change.to !== null ? toldOf({ ...one, role: change.to }) : one,
        );
        return Promise.resolve(made);
      },
    },
  };
}
