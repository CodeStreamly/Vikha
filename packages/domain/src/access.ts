// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Rights inside a workspace: who may see and change which area and which projects.
 *
 * @remarks
 * A role is only a template of areas; the owner then changes each person's areas and projects by hand, and those
 * changes win area by area. The templates are the design system's `GanttAccess.ROLES`, so the page draws what the
 * server allows (`apps/gantt/server/test/architecture/accessRoles.test.ts` compares them). The server decides with
 * these rules; the page only hides what the server already refuses.
 */

/** A role: a template of areas. */
export type AccessRole = 'owner' | 'manager' | 'member' | 'finance' | 'client';

/** What a person's rights are set by. */
export type AccessArea = 'tasks' | 'meetings' | 'chart' | 'load' | 'timeOff' | 'money' | 'people' | 'settings' | 'log';

/** How far a person may go in an area. */
export type AccessLevel = 'none' | 'view' | 'edit';

/** Which projects a person sees: every one, or these by id. */
export type ProjectsSeen = 'all' | readonly string[];

/** The areas, in the order the design system lists them. */
export const ACCESS_AREAS: readonly AccessArea[] = [
  'tasks',
  'meetings',
  'chart',
  'load',
  'timeOff',
  'money',
  'people',
  'settings',
  'log',
];

/** A person's rights in full: a level for every area, and the projects they see. */
export interface Access {
  readonly areas: Readonly<Record<AccessArea, AccessLevel>>;
  readonly projects: ProjectsSeen;
}

/** The rights changed by hand over a role's template. */
export interface MemberAccess {
  readonly areas?: Readonly<Partial<Record<AccessArea, AccessLevel>>> | undefined;
  readonly projects?: ProjectsSeen | undefined;
}

/** Whether a person is in the workspace: invited and not in yet, in, or left (keeping their history). */
export type MemberState = 'invited' | 'active' | 'left';

/** A person in a workspace: their sign-in email, who they are on the team, their role, rights and state. */
export interface WorkspaceMember {
  /** Their sign-in email, lower case. */
  readonly email: string;
  /** Their id on the team; null for one not on it. */
  readonly person: string | null;
  readonly role: AccessRole;
  readonly access: MemberAccess;
  readonly state: MemberState;
}

/** What a person may do in a workspace: their role, what was changed by hand over it, and whether they are in. */
export type MemberRights = Pick<WorkspaceMember, 'role' | 'access' | 'state'>;

/** A level for every area. */
function every(level: AccessLevel): Record<AccessArea, AccessLevel> {
  return {
    tasks: level,
    meetings: level,
    chart: level,
    load: level,
    timeOff: level,
    money: level,
    people: level,
    settings: level,
    log: level,
  };
}

/** Each role's template, as the design system's `GanttAccess.ROLES`. */
export const ROLE_TEMPLATES: Readonly<Record<AccessRole, Access>> = {
  owner: { areas: { ...every('edit'), log: 'view' }, projects: 'all' },
  manager: { areas: { ...every('edit'), settings: 'view', log: 'view' }, projects: 'all' },
  member: {
    areas: {
      ...every('none'),
      tasks: 'edit',
      meetings: 'edit',
      chart: 'view',
      load: 'view',
      timeOff: 'view',
      people: 'view',
    },
    projects: 'all',
  },
  finance: {
    areas: {
      ...every('none'),
      tasks: 'view',
      chart: 'view',
      load: 'view',
      timeOff: 'view',
      money: 'edit',
      people: 'view',
    },
    projects: 'all',
  },
  client: { areas: { ...every('none'), tasks: 'view', chart: 'view' }, projects: [] },
};

/** A member as kept: in, with nothing changed by hand, unless the fields say otherwise. */
export function workspaceMember(
  fields: Pick<WorkspaceMember, 'email' | 'person' | 'role'> & Partial<Pick<WorkspaceMember, 'access' | 'state'>>,
): WorkspaceMember {
  return { access: {}, state: 'active', ...fields };
}

/** What a member was given in full: the role's template with the changes by hand over it; the owner's is the template. */
export function accessGiven(member: MemberRights): Access {
  const template = ROLE_TEMPLATES[member.role];
  if (member.role === 'owner') return template;
  return {
    areas: { ...template.areas, ...member.access.areas },
    projects: member.access.projects ?? template.projects,
  };
}

/**
 * A member's rights in full: what they were given, but for one whose role is client, who reaches no project.
 *
 * @remarks
 * A client is shown on a project only what was opened to them there, and that is not kept yet; the projects they were
 * given say less, so nothing is answered from them.
 */
export function accessOf(member: MemberRights): Access {
  const given = accessGiven(member);
  return member.role === 'client' ? { ...given, projects: [] } : given;
}

/** The rank of a level, so that edit includes view. */
const RANK: Readonly<Record<AccessLevel, number>> = { none: 0, view: 1, edit: 2 };

/** Whether the person may do this in the area: only one who is in, and only as far as their level goes. */
export function canDo(member: MemberRights | null, area: AccessArea, need: 'view' | 'edit' = 'view'): boolean {
  if (member?.state !== 'active') return false;
  return RANK[accessOf(member).areas[area]] >= RANK[need];
}

/** Whether one with this access changes what the projects they see are called: one who edits the chart or the settings. */
export function mayNameProjects({ areas }: Access): boolean {
  return areas.chart === 'edit' || areas.settings === 'edit';
}

/**
 * Whether the person makes projects in Vikha itself: the workspace's owner or a manager of it, one who is in.
 *
 * @security making a project - apart from the right to edit the chart, which does not give it
 */
export function mayAddProjects(member: MemberRights | null): boolean {
  return member?.state === 'active' && (member.role === 'owner' || member.role === 'manager');
}

/** Whether the person sees the project: only one who is in, and only one of their projects. */
export function seesProject(member: WorkspaceMember | null, project: string): boolean {
  if (member?.state !== 'active') return false;
  const { projects } = accessOf(member);
  return projects === 'all' || projects.includes(project);
}

/**
 * Whether one access reaches no further than another: no area at a higher level, and no project outside the other's.
 *
 * @remarks
 * A person who may edit the team grants only within their own access, so nobody raises anyone, themselves included,
 * above what they hold.
 */
export function reachesNoFurther(inner: Access, outer: Access): boolean {
  const isEveryAreaWithin = ACCESS_AREAS.every((area) => RANK[inner.areas[area]] <= RANK[outer.areas[area]]);
  if (outer.projects === 'all') return isEveryAreaWithin;
  const { projects: allowed } = outer;
  return isEveryAreaWithin && inner.projects !== 'all' && inner.projects.every((project) => allowed.includes(project));
}
