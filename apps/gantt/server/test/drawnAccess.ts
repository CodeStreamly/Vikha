// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * People's rights drawn at random, for the tests that hold the access rules for every person, role and set of opened
 * projects.
 *
 * @remarks
 * The owner is not drawn: a workspace's settings name them, no kept row does. The history is never drawn above
 * «view»: nobody holds more of it, the owner included, so nobody can be given it.
 */
import { fc } from '@fast-check/vitest';
import { ACCESS_AREAS, workspaceMember, type Access, type AccessLevel, type WorkspaceMember } from '@vikha/domain';
import { makeEmail } from './factories.ts';

/** The projects of every drawn workspace. */
export const PROJECTS = ['site', 'app', 'crm'] as const;

/** The levels, each holding those before it. */
export const LEVELS: readonly AccessLevel[] = ['none', 'view', 'edit'];

/** Any level. */
const level = fc.constantFrom<AccessLevel>('none', 'view', 'edit');

/** An arbitrary level of each area. */
const levels = {
  ...{ tasks: level, meetings: level, chart: level, load: level, timeOff: level },
  ...{ money: level, people: level, settings: level, log: fc.constantFrom<AccessLevel>('none', 'view') },
};

/** Some of the projects, none and each of them among the cases. */
export const someProjects = fc.subarray([...PROJECTS]);

/** Which projects are opened: every one, or some. */
const opened = fc.oneof(fc.constant('all' as const), someProjects);

/** A level of every area. */
export const areaLevels: fc.Arbitrary<Access['areas']> = fc.record(levels);

/** Rights in full: a level of every area, and the projects opened. */
export const accesses: fc.Arbitrary<Access> = fc.record({ areas: areaLevels, projects: opened });

/** A role anyone but the owner has. */
const roles = fc.constantFrom('manager', 'member', 'finance', 'client');

/**
 * Rights changed by hand over a role: none, some or all of the areas, and the projects or not; the settings alone
 * among the cases, which give a manager as much as the owner has.
 */
const byHand = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ areas: fc.record(levels, { requiredKeys: [] }), projects: opened }, { requiredKeys: [] }),
  },
  { weight: 1, arbitrary: fc.constant({ areas: { settings: 'edit' as const } }) },
);

/** Whether they are in the workspace: more often in than not. */
const states = fc.constantFrom('active', 'active', 'active', 'invited', 'left');

/** The person of this name, by their email at Acme, with any role, rights by hand and state. */
export function drawnMember(name: string): fc.Arbitrary<WorkspaceMember> {
  return fc
    .record({ role: roles, access: byHand, state: states })
    .map((drawn) => workspaceMember({ email: makeEmail(name), person: name, ...drawn }));
}

/** Whether one level reaches no further than another. */
function isLevelWithin(inner: AccessLevel, outer: AccessLevel): boolean {
  return LEVELS.indexOf(inner) <= LEVELS.indexOf(outer);
}

/** The areas and the projects the first access holds beyond the second: none when it reaches no further. */
export function beyond(inner: Access, outer: Access): string[] {
  const areas = ACCESS_AREAS.filter((area) => !isLevelWithin(inner.areas[area], outer.areas[area]));
  if (outer.projects === 'all') return areas;
  const { projects } = outer;
  const asked = inner.projects === 'all' ? ['all'] : inner.projects;
  return [...areas, ...asked.filter((project) => !projects.includes(project))];
}

/** The access with every area at most at these levels. */
export function lowered({ areas, projects }: Access, most: Access['areas']): Access {
  const left = { ...areas };
  for (const area of ACCESS_AREAS) if (!isLevelWithin(left[area], most[area])) left[area] = most[area];
  return { areas: left, projects };
}

/** The access with these projects taken away: of every project, those left are the others. */
export function withoutProjects(access: Access, taken: readonly string[]): Access {
  const held = access.projects === 'all' ? PROJECTS : access.projects;
  return { ...access, projects: held.filter((project) => !taken.includes(project)) };
}
