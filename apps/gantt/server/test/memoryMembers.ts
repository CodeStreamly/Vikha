// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The people of a workspace and its roles kept in memory, and the copy as the team's access reads it over any plan. */
import type { Role, WorkspaceMember } from '@vikha/domain';
import type { MembersStore, RoleChange, RolesStore, SeatChange } from '../src/application/ports.ts';
import type { PlanService } from '../src/application/refresh.ts';
import type { TeamAccess } from '../src/application/teamAccess.ts';
import { memberByEmail, teamFrom } from '../src/domain/team.ts';
import type { Workspace } from '../src/domain/workspace.ts';
import type { CopyWorkspace } from '../src/application/workspace.ts';
import type { PlanGround } from '../src/domain/rights.ts';

/** A project that no task of the fixtures is in and nobody works on: the one of those who see no other. */
const EMPTY_PROJECT = { id: 'elsewhere', team: [] };

/** The plan's projects and people, with the project nobody works on. */
async function widened(plans: Pick<PlanService, 'ground'>): Promise<PlanGround> {
  const { projects, people } = await plans.ground();
  return { people, projects: [...projects, EMPTY_PROJECT] };
}

/** The copy with the projects and people of this plan, and one project more, in place of its own. */
export function copyOver(
  copy: CopyWorkspace,
  plans: Pick<PlanService, 'ground'>,
): ConstructorParameters<typeof TeamAccess>[0] {
  return {
    held: () => copy.held(),
    nameRead: () => copy.nameRead(),
    team: () => copy.team(),
    parts: () => ({ plans: { ground: () => widened(plans) } }),
  };
}

/** A member as kept, who changed them and why. */
export interface MemberKept {
  readonly member: WorkspaceMember;
  readonly by: string;
  readonly note: string;
}

/** The change that keeps this member as a test has them, judged by nobody. */
export function seatOf({ member, by, note }: MemberKept): SeatChange {
  return { email: member.email, by, note, judge: () => member };
}

/** The members kept in memory, per workspace, with every change in order. */
export class MemoryMembers implements MembersStore {
  readonly changes: (MemberKept & { readonly workspace: string })[] = [];
  /** The roles kept, the same in every workspace. */
  readonly held: Role[] = [];

  /** The workspace's last change per email. */
  kept(workspace: string): Promise<WorkspaceMember[]> {
    const last = new Map<string, WorkspaceMember>();
    for (const change of this.changes) if (change.workspace === workspace) last.set(change.member.email, change.member);
    return Promise.resolve([...last.values()]);
  }

  /** Every change of a role, in order. */
  readonly roleChanges: Omit<RoleChange, 'judge'>[] = [];

  /** The roles kept, as the store gives them and changes them. */
  readonly roles: RolesStore = {
    kept: () => Promise.resolve([...this.held]),
    change: (workspace, change) => this.#changeRole(workspace, change),
  };

  /** Keep the seat as it is judged on what is kept at that moment. */
  async change(workspace: string, { email, judge, ...told }: SeatChange): Promise<WorkspaceMember> {
    const members = await this.kept(workspace);
    const theirs = this.changes.filter((one) => one.workspace === workspace && one.member.email === email);
    const states = new Set(theirs.map((one) => one.member.state));
    const member = judge({
      ...{ members, roles: [...this.held] },
      hasComeIn: states.has('active') || (states.size > 0 && !states.has('invited')),
    });
    this.changes.push({ workspace, member, ...told });
    return member;
  }

  /** Keep the change of a role as it is judged on what is kept at that moment, with the seats it moves. */
  async #changeRole(workspace: string, { judge, ...told }: RoleChange): Promise<Role> {
    const members = await this.kept(workspace);
    const { role, isKept, moved } = judge({ roles: [...this.held], members });
    const others = this.held.filter(({ id }) => id !== role.id);
    this.held.splice(0, this.held.length, ...others, ...(isKept ? [role] : []));
    this.changes.push(...moved.map((member) => ({ workspace, member, by: told.by, note: '' })));
    this.roleChanges.push(told);
    return role;
  }

  /** Keep the member as a test has them, judged by nobody. */
  keep(workspace: string, change: MemberKept): Promise<void> {
    this.changes.push({ workspace, ...change });
    return Promise.resolve();
  }
}

/** Whether the person with this address, lower case, is in the workspace: by an active row, or by its team with no row. */
export async function isNamedIn(
  members: MemoryMembers,
  { id, settings }: Pick<Workspace, 'id' | 'settings'>,
  email: string,
): Promise<boolean> {
  const row = (await members.kept(id)).find((member) => member.email === email);
  if (row !== undefined) return row.state === 'active';
  return memberByEmail(teamFrom(settings.team ?? {}), email) !== null;
}
