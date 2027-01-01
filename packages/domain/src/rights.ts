// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a member may do with each kind of data, on which projects and with whose records, and what gives it to them.
 *
 * @remarks
 * Rights come from their roles' ticks, their exceptions, what is about themselves, and being the owner; the widest
 * counts. No name and no id gives any.
 */
import type { ProjectsSeen } from './access.ts';
import {
  covers,
  everyProject,
  isClientOnly,
  isMine,
  PROJECT_TO_COME,
  rolesKept,
  type MemberRoles,
  type RoleAsk,
  type RoleException,
  type RoleMember,
  type RoleSpace,
} from './memberRoles.ts';
import { FOR_CLIENTS, ROLE_KINDS, ROLE_REACHES, type RoleKindRow, type RoleWhose } from './roleKinds.ts';
import { roleOpens, roleRow, type RoleRow } from './roles.ts';

/** What gives a right, and whose records it reaches: `by` is a role's id, `except`, `owner`, or `self` for one's own. */
export interface RightSource {
  readonly by: string;
  readonly whose: RoleWhose;
}

/** One question of a right on one project, with the kind's own row of the table. */
interface AskedThere extends RoleAsk {
  readonly row: RoleKindRow;
  readonly project: string;
}

/** A row that may give the right: what it was given as, and what is left of it under an exception. */
interface Giving {
  readonly by: string;
  readonly projects: ProjectsSeen;
  readonly whole: RoleRow;
  readonly left: RoleRow;
}

/** The kind's row of the table, when the kind offers the act. */
function rowOffering({ kind, act }: RoleAsk): RoleKindRow | undefined {
  return ROLE_KINDS.find(({ id, acts }) => id === kind && acts.includes(act));
}

/** Whether a member has, on the project, a role that the workspace has. */
export function hasRoleOn(space: RoleSpace, given: MemberRoles, project: string): boolean {
  return given.roles.some(({ role, projects }) => covers(projects, project) && roleOpens(space.roles, role) !== null);
}

/** The exception that stands for a kind on a project: the one that names the project before the one for all of them. */
function exceptionAt({ except }: MemberRoles, { kind, project }: AskedThere): RoleException | undefined {
  const there = except.filter(({ projects, can }) => can[kind] !== undefined && covers(projects, project));
  return there.find(({ projects }) => projects !== 'all') ?? there[0];
}

/**
 * Whether an exception gives what it says there: only beside a role that the workspace has.
 *
 * @remarks
 * The one for all projects gives beside any role of theirs, but not where the role they were given is gone.
 */
function isBesideRole(space: RoleSpace, given: MemberRoles, at: { stands: RoleException; project: string }): boolean {
  if (hasRoleOn(space, given, at.project)) return true;
  return at.stands.projects === 'all' && !given.roles.some(({ projects }) => covers(projects, at.project));
}

/** A row cut by an exception's: the acts of both, at the narrower of the two reaches. */
function cutBy(row: RoleRow, cut: RoleRow): RoleRow {
  const isWithin = ROLE_REACHES.slice(ROLE_REACHES.indexOf(row.whose)).includes(cut.whose);
  return { do: row.do.filter((act) => cut.do.includes(act)), whose: isWithin ? cut.whose : row.whose };
}

/** The rows that may give the right on the project: the exception that stands there, else each role's, cut by it. */
function givingAt(space: RoleSpace, given: MemberRoles, asked: AskedThere): Giving[] {
  const stands = exceptionAt(given, asked);
  const cut = stands && roleRow(stands, asked.row);
  if (stands && cut && isBesideRole(space, given, { stands, project: asked.project })) {
    return [{ by: 'except', projects: stands.projects, whole: cut, left: cut }];
  }
  return given.roles.map(({ role, projects }) => {
    const whole = roleRow(roleOpens(space.roles, role) ?? { can: {} }, asked.row);
    return { by: role, projects, whole, left: cut ? cutBy(whole, cut) : whole };
  });
}

/**
 * What the member's roles and exceptions give of an act on one project.
 *
 * @remarks
 * A row that reaches everyone, or the person's own teams, counts on every project; any other only where they have a
 * role. A client is bound to their projects by every row, and has only what can be opened to a client.
 */
function givenAt(space: RoleSpace, given: MemberRoles, asked: AskedThere): RightSource[] {
  const isBound = isClientOnly(space.roles, given.roles);
  if (isBound && FOR_CLIENTS[asked.kind]?.includes(asked.act) !== true) return [];
  const isOnProject = hasRoleOn(space, given, asked.project);
  const isReached = (projects: ProjectsSeen, { whose }: RoleRow): boolean =>
    (isOnProject && covers(projects, asked.project)) || (!isBound && (whose === 'all' || whose === 'people'));
  return givingAt(space, given, asked)
    .filter(({ left }) => left.do.includes(asked.act))
    .filter(({ projects, whole, left }) => isReached(projects, whole) && isReached(projects, left))
    .map(({ by, left }) => ({ by, whose: left.whose }));
}

/** The sources, each once, the widest first. */
function widestFirst(sources: readonly RightSource[]): RightSource[] {
  const each = new Map(sources.map((source) => [`${source.whose} ${source.by}`, source]));
  return ROLE_REACHES.flatMap((reach) => [...each.values()].filter(({ whose }) => whose === reach));
}

/**
 * The right to what is one's own: everybody's on the team, whatever their roles.
 *
 * @remarks
 * A record of a project counts only where they have a role, since it would say that the project exists.
 */
function ownOf(space: RoleSpace, person: string | null, ask: RoleAsk & { isHere: boolean }): RightSource[] {
  const isOnTeam = person !== null && space.people.includes(person);
  return ask.isHere && isOnTeam && isMine(ask) ? [{ by: 'self', whose: 'own' }] : [];
}

/** What lets a member do this, the widest first; nothing when they may not. */
export function gives(space: RoleSpace, member: RoleMember | null, ask: RoleAsk): RightSource[] {
  const row = rowOffering(ask);
  if (!member || !row || member.state === 'left') return [];
  if (member.role === 'owner') return [{ by: 'owner', whose: 'all' }];
  const given = rolesKept(space.roles, member);
  const asked = ask.project === undefined ? everyProject(space) : [ask.project];
  const isHere = row.of !== 'project' || asked.some((project) => hasRoleOn(space, given, project));
  return widestFirst([
    ...asked.flatMap((project) => givenAt(space, given, { kind: ask.kind, act: ask.act, row, project })),
    ...ownOf(space, member.person, { ...ask, isHere }),
  ]);
}

/** Whether a member may do this. */
export function may(space: RoleSpace, member: RoleMember | null, ask: RoleAsk): boolean {
  return gives(space, member, ask).length > 0;
}

/**
 * Whether a member sees that a project exists: they have a role on it, or one that reaches every project.
 *
 * @security every member - a project they do not see is answered as one that does not exist
 */
export function seesProjectByRoles(space: RoleSpace, member: RoleMember | null, project: string): boolean {
  if (!member || member.state === 'left') return false;
  if (hasRoleOn(space, rolesKept(space.roles, member), project)) return true;
  const kinds = ROLE_KINDS.filter(({ of }) => of === 'project');
  return kinds.some(({ id }) => may(space, member, { kind: id, act: 'see', project }));
}

/** The projects where a member may do this: `all` when it is every one there is and every one to come, else their ids. */
export function projectsFor(
  space: RoleSpace,
  member: RoleMember | null,
  { kind, act }: Pick<RoleAsk, 'kind' | 'act'>,
): ProjectsSeen {
  const every = everyProject(space);
  const open = every.filter((project) => may(space, member, { kind, act, project }));
  return open.length === every.length ? 'all' : open.filter((project) => project !== PROJECT_TO_COME);
}

/** The people of the teams this person leads, themselves among them. */
function peopleLed({ teams = [] }: RoleSpace, person: string): string[] {
  return teams.filter(({ lead }) => lead === person).flatMap(({ lead, members }) => [lead, ...members]);
}

/** The people a member's roles, exceptions and what is their own reach with this: `all`, or their ids. */
function peopleGiven(
  space: RoleSpace,
  member: RoleMember | null,
  { kind, act }: Pick<RoleAsk, 'kind' | 'act'>,
): 'all' | readonly string[] {
  const isGiven = (reach: RoleWhose, project?: string): boolean =>
    gives(space, member, { kind, act, project }).some(({ whose }) => whose === reach);
  if (isGiven('all') || isGiven('projects', PROJECT_TO_COME)) return 'all';
  const met = space.projects.filter(({ id }) => isGiven('projects', id)).flatMap(({ people }) => people);
  const person = member?.person ?? null;
  if (person === null) return [...new Set(met)];
  const led = isGiven('people') ? peopleLed(space, person) : [];
  const own = isGiven('own') ? [person] : [];
  return [...new Set([...met, ...led, ...own])];
}

/**
 * The people whose records of a kind a member may do this with: `all`, or their ids.
 *
 * @remarks
 * Nobody decides on a record of their own, whatever their roles say: whoever decides on everybody's decides on everybody
 * else's. The owner alone, who has nobody above them, decides on theirs too.
 *
 * @security time off and days of leave - nobody but the owner answers their own request
 */
export function peopleFor(
  space: RoleSpace,
  member: RoleMember | null,
  ask: Pick<RoleAsk, 'kind' | 'act'>,
): 'all' | readonly string[] {
  const reached = peopleGiven(space, member, ask);
  if (ask.act !== 'decide' || member === null || member.role === 'owner') return reached;
  return (reached === 'all' ? space.people : reached).filter((person) => person !== member.person);
}
